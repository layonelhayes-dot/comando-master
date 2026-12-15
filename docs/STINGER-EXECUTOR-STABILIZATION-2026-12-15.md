# STINGER — estabilização do executor central

**Data:** 15/12/2026  
**Repositório:** `layonelhayes-dot/comando-master`  
**Branch:** `ksi/master-reconstruction-2026-12-13`  
**PR:** #62, draft e não mesclada  
**Escopo:** auditoria e estabilização do fluxo de execução, sem deploy ou ativação de worker.

## Diagnóstico da implementação anterior

1. O caminho assíncrono passava pelo executor `processStingerTask`, com token de lease, heartbeat, checkpoints e finalização por RPC.
2. O caminho síncrono executava diretamente a função de engenharia e atualizava `stinger_tasks` por operações REST comuns. Não usava `lease_token`, heartbeat, checkpoints nem as RPCs de finalização protegida.
3. Isso criava dois comportamentos diferentes conforme `STINGER_ASYNC_WORKER_ENABLED`.
4. Falhas de pré-execução durante a validação de aprovação ou leitura das credenciais podiam deixar a tarefa em `running` até a expiração da lease. A reconciliação posterior poderia classificá-las como resultado externo incerto, embora a engenharia nem tivesse começado.
5. O README do worker ainda instruía aplicar três versões antigas de migração, já substituídas e registradas no Supabase na fase 1.

## Alterações implementadas

### 1. Caminho único de execução
- O modo síncrono agora cria um token UUID de lease e uma lease inicial de cinco minutos.
- O modo síncrono encaminha a tarefa para o mesmo `processStingerTask` utilizado pelo worker.
- Os dois modos compartilham verificação da aprovação consumida, conferência do escopo imutável, heartbeat, checkpoints e finalização por RPC.
- A resposta síncrona mantém os campos esperados pela interface: resumo, análise, arquivos alterados, commit e Pull Request.

### 2. Proteção da lease
- Heartbeat renova a lease a cada 60 segundos, com duração de 300 segundos.
- Checkpoints usam `ksi_checkpoint_stinger_task` e preservam `approvalId`, digest do pedido, branch e SHA aprovado.
- Finalização usa exclusivamente `ksi_finalize_stinger_task`, vinculada ao usuário, tarefa e token de lease.
- Heartbeat em andamento é aguardado antes da finalização para evitar uma corrida entre renovação e encerramento.
- Se a lease for perdida, o executor não tenta repetir a operação.

### 3. Falhas de pré-execução e de execução
- Falhas de aprovação inválida, envelope inválido ou credenciais indisponíveis são registradas como `not_started`, com `reviewRequired=false`.
- Falhas temporárias de consulta ao banco ou ao cofre podem entrar em `retry_wait` somente quando a tarefa veio do worker assíncrono.
- No modo síncrono, não há retry invisível: a tarefa é encerrada com segurança e o proprietário precisa corrigir a causa e solicitar nova aprovação.
- Depois que a execução de engenharia começa, falhas são classificadas como `uncertain`, com `reviewRequired=true`. Não há replay automático.
- A função de evidência foi isolada e recebeu testes para distinguir esses dois cenários.

### 4. Integridade de aprovação
- A execução continua exigindo aprovação consumida vinculada ao usuário, projeto, branch, digest do pedido/contexto e SHA completo de 40 caracteres.
- A função de engenharia verifica se a branch ainda está no SHA aprovado.
- A branch-base é conferida novamente antes da publicação.
- As alterações são publicadas em branch isolada e Pull Request; a branch principal não é atualizada diretamente.

### 5. Worker e documentação
- O worker continua sendo um dispatcher: reivindica uma tarefa e encaminha o processamento à Edge Function. Ele não escreve diretamente no GitHub.
- A autenticação interna exige service-role em Bearer e `apikey`, além do segredo independente do worker.
- O README foi corrigido para conferir as versões remotas `20261215183038`, `20261215183055` e `20261215183108`. Ele agora proíbe reaplicá-las.
- A sequência de ativação deixa claro que o worker só deve ser habilitado após validação, deployment controlado, configuração de segredos e teste aprovado.

## Validação automatizada

Na execução de CI da PR #62, commit de implementação `af9f7f95263d42a6afbd3d8a1c1e7ea2e5464234`:

- Type-check da Edge Function STINGER: aprovado.
- Lint do código STINGER e testes: aprovado.
- Auditoria de dependências: aprovada.
- Testes automatizados do projeto: aprovados.
- Testes de contrato do worker: aprovados.
- Testes do sandbox KS-BT: aprovados.
- Testes nativos de especificação KS-C: aprovados.
- Build de produção web: aprovado.
- Varredura Gitleaks do histórico: aprovada.

A compilação isolada do template Android e o workflow de geração do APK KSI são verificações adicionais de plataforma, não critérios funcionais do executor STINGER. Seus resultados devem ser registrados separadamente.

## Limites e ações não executadas

- Nenhuma Edge Function foi publicada.
- Nenhum worker foi criado ou ativado no Render.
- Nenhuma secret foi criada, lida ou alterada.
- Nenhuma tarefa real foi executada contra um repositório de teste.
- Nenhum commit foi feito em `main`; nenhuma PR foi mesclada.
- Não houve validação operacional de ponta a ponta em ambiente implantado.

## Resultado da fase

**Implementação e validação automatizada do núcleo STINGER concluídas.** O caminho síncrono deixou de contornar as proteções duráveis, e as falhas de pré-execução passaram a ser tratadas de forma distinta de operações com efeitos externos incertos.

**Gate operacional ainda aberto:** a comprovação real de uma tarefa controlada depende de publicar a Edge Function revisada e executar em ambiente de teste com credenciais e repositório autorizados. Isso não foi feito nesta fase para preservar o controle de mudanças e evitar custos/efeitos externos sem aprovação específica. A homologação operacional completa permanece para a etapa de testes operacionais do plano.
