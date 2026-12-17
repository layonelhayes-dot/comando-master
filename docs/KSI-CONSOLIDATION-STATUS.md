# KSI — Estado de consolidação

**Data da revisão:** 2026-12-09 (snapshot histórico; não representa o estado completo em 2026-12-11)  
**Escopo:** registro histórico da consolidação inicial de KSI, STINGER e KS-C. Para o estado atual dos 13 componentes, consultar [KSI Master Ecosystem Audit](KSI-MASTER-ECOSYSTEM-AUDIT-2026-12-11.md).

## Modelo arquitetural oficial

A **KSI é o ecossistema tecnológico completo** — o prédio que reúne ferramentas, modelos de IA, APIs, integrações, infraestrutura, serviços e componentes especializados.

O **STINGER é o operador central dentro da KSI**. Ele interpreta solicitações e utiliza os recursos disponíveis no ecossistema para conversar, pesquisar, analisar, desenvolver, criar mídias, testar, corrigir e executar operações autorizadas. Não é apenas um agente de programação.

O **KS-C é o componente especializado em empacotamento e integração nativa**. Ele prepara e empacota projetos compatíveis para as plataformas suportadas; não substitui o STINGER nem é responsável por desenvolver o produto.

## Estado por componente

| Componente | Implementado no código | Parcial / não comprovado |
|---|---|---|
| KSI | Interface web, autenticação owner-only, integração Supabase, persistência local, sessões por projeto, cofre de integrações, diagnósticos e ponte Capacitor. | Instalação e execução em dispositivo físico, persistência após reinicialização, operação offline completa e estabilidade prolongada ainda precisam de validação em hardware. |
| STINGER | Conversação, análise e planejamento de projetos, leitura de repositórios, geração de alterações, integração GitHub, Pull Requests, verificação de CI, reparos limitados, navegação/pesquisa web, processamento de documentos e recursos de imagem. | Execução de engenharia ainda possui limites de arquivos/tamanho e escopo de caminhos; análise/execução de código agora possui fallback OpenAI → Gemini → Nemotron; as três rotas estão implementadas, mas inferência real com credenciais do owner ainda não foi validada; áudio, voz e vídeo não formam ainda um fluxo multimídia completo. |
| KS-C | Contratos internos, runtime, ponte Capacitor, template Android, workflows de APK/AAB, build iOS sem assinatura e instalador Windows Tauri 2 com bridge nativa para dispositivo, rede, armazenamento local, arquivos e câmera. | Contrato de intake tipado com validação de repositório, SHA imutável, stack e plataforma foi implementado e testado; o runner isolado que faz checkout real, instala dependências e compila projetos externos ainda não está implementado nem comprovado. Builds anteriores geraram artefatos não assinados; instalação e atualização física não estão validadas. Notificações Windows ainda usam agendamento Web enquanto o app permanece aberto; não há equivalência nativa persistente. |

## Evidências e limites de validação

### Código e CI

- Branch de desenvolvimento: `android/local-native-app` (base histórica) e branch de consolidação `ksi/consolidation-2026-12-09`.
- PR de consolidação: [PR #14](https://github.com/layonelhayes-dot/comando-master/pull/14), aberta em modo draft. A branch foi reconciliada com `main` por merge commit `76c2fb81`; está 0 commits atrás e o GitHub reporta `mergeable=true`, aguardando checks. Não incorporar à `main` sem autorização.
- PR anterior: [PR #5](https://github.com/layonelhayes-dot/comando-master/pull/5), permanece separada, 4 commits atrás da `main` e com conflito (`dirty`); não incorporar sem revisão/reconciliação.
- CI de referência do commit `66ea1be1fccc1d4d67f1f4a54cd97a07a9938254`: validação web/Edge Function, build Android, security scan e build multiplataforma concluídos com sucesso.
- A aprovação de CI confirma apenas os testes e compilações executados pelos workflows. Não comprova execução em hardware, inferência com credenciais reais, assinatura de distribuição nem implantação em produção.

### Artefatos de referência

- APK Android de depuração e AAB foram gerados em CI.
- O build iOS de referência produziu XCArchive sem assinatura, não um IPA final de distribuição.
- O build Windows de referência produziu MSI sem assinatura.
- Tamanhos históricos aproximados: APK KSI 6 MB, AAB 5,6 MB e APK template KS-C 822 KB. Esses números não são garantia para builds futuros.

## Pendências técnicas conhecidas

1. Transformar o KS-C em pipeline genérico de intake/build para projetos compatíveis, usando commit SHA imutável.
2. Validar o APK instalado em hardware físico, incluindo tela inicial, autenticação, persistência, rede, armazenamento, permissões e retomada; executar validação equivalente do MSI/Tauri em Windows físico.
3. Finalizar assinatura e distribuição Android, iOS e Windows.
4. Ampliar execução progressiva do STINGER para tarefas grandes com lotes, checkpoints, testes e rollback.
5. Executar inferência real e testes de contrato para a contingência OpenAI → Gemini → Nemotron em planejamento e engenharia; a cadeia de fallback já está implementada, mas não foi testada com credenciais reais.
6. Completar recursos de voz, áudio e vídeo com provedores efetivamente configurados e testados.
7. Completar a auditoria de autorização server-side de todas as operações mutáveis. Execução de repositório, reparo de PR, armazenamento de credenciais, dispatch de workflow e automação de navegador exigem confirmação explícita no servidor; o reparo de PR agora também exibe uma confirmação específica imediatamente antes de alterar a branch. A execução de repositório exige aprovação de uso único vinculada ao escopo.
8. Completar memória operacional e retomada de tarefas interrompidas.
9. Manter e ampliar testes de redaction para novos formatos de credenciais; os padrões atuais incluem tokens NVIDIA `nvapi-` e a varredura de histórico do GitHub passou.
10. Resolver lockfiles reprodutíveis dos wrappers e a vulnerabilidade dev-only `tar`, ou manter exceção formal com prazo e controles compensatórios.
11. Concluir a reconciliação de toda a documentação legada e manter auditorias que separem falhas operacionais de defeitos comprovados no produto; roadmap KS-C, modelo de segurança e estado de consolidação já foram atualizados. A auditoria diária agora tenta OpenAI → Gemini → Nemotron e publica auditoria incompleta quando nenhum provedor responde, em vez de interromper antes de registrar o problema.

## Atualizações da consolidação em 2026-12-09

- A PR #14 recebeu contratos de capacidades, intake imutável do KS-C e eventos locais de ciclo de vida do STINGER; transições inválidas e regressão de timestamp são rejeitadas. O intake ainda não executa checkout/build genérico.
- A execução STINGER agora registra uma linha em `stinger_tasks` após consumir a aprovação, persiste contexto, checkpoint inicial, evidência de aprovação consumida e estado final `completed` ou `failed`; resposta de sucesso inclui `taskId`.
- Foi corrigido um defeito crítico no roteamento de engenharia: o provedor OpenAI primário chamava recursivamente `askStingerModel`; agora chama `askOpenAI` e usa uma cadeia explícita testada OpenAI → Gemini → Nemotron. A inferência real com chaves do owner ainda precisa ser validada. A consulta `task-history` retorna metadados do owner, sem expor request/context no histórico, e a KSI ganhou painel visual de histórico. Tarefas `running` com lease expirado são marcadas como `failed / interrupted-needs-retry`, preservando checkpoint e evidências anteriores e registrando que o resultado da operação é incerto; o owner deve verificar a PR antes de tentar novamente. O limite de request foi alinhado em 40.000 caracteres e o contexto em 24.000; a normalização de títulos tem testes unitários. A retomada automática/worker e heartbeat ainda não existem.
- A execução de alterações em repositórios exige confirmação explícita e aprovação de uso único, emitida pelo servidor e vinculada ao conteúdo integral da solicitação/contexto, projeto e branch. A aprovação é consumida atomicamente, expira em cinco minutos e não pode ser reutilizada. Reparo de PR, armazenamento de credenciais, dispatch de workflow e automação de navegador também têm confirmação server-side.
- As migrations `20261210002549_ksi_operation_approval_ledger`, `20261210004150_drop_unused_ksi_operation_approval_expiry_index` e `20261210004209_index_ksi_operation_approval_user_fk` foram aplicadas ao projeto Supabase `yhesbpspjprmeuehxwyp`. Verificação SQL confirmou RLS ativo, acesso de leitura negado a `anon` e `authenticated`, e leitura disponível a `service_role`.
- O Security Advisor continua reportando cinco tabelas service-only sem políticas RLS como informação; elas não possuem privilégios para clientes e permanecem restritas ao backend. A proteção contra senhas vazadas segue como único alerta WARN de segurança. O Performance Advisor reporta índices ainda não usados no baixo volume atual; o índice de `user_id` das aprovações foi mantido para suportar a chave estrangeira e a limpeza de aprovações expiradas.
- O alerta de proteção contra senhas vazadas permanece pendente por depender de plano/configuração Supabase.
- A reconciliação do histórico com `main` foi concluída pelo merge commit `76c2fb81`; a PR #14 está alinhada à base, permanece draft e não foi incorporada.
- A branch de consolidação foi reconciliada com `main` pelo merge commit `76c2fb81` e permanece sem merge na `main`. Head de código verificado nesta retomada: `812e66dc2e51dae089b8fdcd93da2e767dccc26c`. No head de código, Security Scan e type-check da Edge Function foram aprovados; os testes web/build e os builders Android/iOS/Windows estavam em execução na última consulta. O Gradle setup v6 concluiu sua etapa de inicialização com sucesso e agora roda em Node 24 com cache básico do GitHub. Os workflows geram manifestos JSON de proveniência e SHA-256 para APK/AAB Android, APK nativo, XCArchive iOS e MSI Windows; os manifestos ainda não são assinados. O status agregado da PR ainda era `unstable`, portanto não considerar tudo concluído.
- A migration `20261210002549_ksi_operation_approval_ledger` está aplicada no Supabase, mas a Edge Function ainda não foi implantada. O deploy continua vinculado à revisão e autorização de publicação da PR.

## Dependências de ação do proprietário

Estas ações não podem ser executadas com segurança apenas por alteração de código:

- Tornar o repositório privado e avaliar impacto em colaboradores, automações e integrações.
- Revogar/rotacionar credenciais que eventualmente tenham aparecido no histórico Git.
- Cadastrar chaves dos provedores diretamente no cofre privado da KSI.
- Configurar no GitHub Actions os secrets `GEMINI_API_KEY` e/ou `NVIDIA_NEMOTRON_API_KEY` para a contingência da auditoria diária; manter `AUDIT_GITHUB_TOKEN`; `AUDIT_REPORT_TOKEN` é fornecido pelo próprio workflow usando `github.token`. A auditoria tenta OpenAI primeiro quando `OPENAI_API_KEY` está configurada.
- Ativar proteção contra senhas vazadas no Supabase quando plano e autorização permitirem.
- Autorizar deploy de Edge Functions/migrations validadas.
- Testar instalação e execução em dispositivo Android físico.
- Disponibilizar certificados e perfis de assinatura Apple e certificado de assinatura Windows, se a distribuição assinada for necessária.
- Autorizar eventual merge da PR #14 ou da PR #5.

## Critérios de conclusão

A consolidação só pode ser considerada validada quando:

- KSI iniciar e operar de forma estável em hardware suportado.
- STINGER conduzir fluxos reais de ponta a ponta com ferramentas disponíveis, permissões corretas, evidências e recuperação.
- KS-C receber um projeto compatível, fixar sua revisão, compilar, verificar e entregar um artefato instalável para cada plataforma validada.
- Testes automatizados, testes de integração e validações físicas correspondentes estiverem registrados.
- Pendências externas estiverem resolvidas ou explicitamente aceitas pelo proprietário.

**Não usar percentuais de conclusão baseados apenas em arquivos, commits ou builds. Medir capacidade comprovada.**
