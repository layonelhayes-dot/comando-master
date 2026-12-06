# STINGER — execução persistente em segundo plano

## Objetivo

Permitir que o STINGER continue executando tarefas depois que a interface da KSI for fechada. A KSI é somente o cliente de interação e acompanhamento; ela não hospeda o processo de execução.

## Arquitetura

`KSI` → `command-center` → `stinger_tasks` (Supabase) → `STINGER Background Worker` → `command-center/worker-execute` → GitHub e provedores de IA.

O worker é um processo independente e contínuo. Ele consulta tarefas persistidas, reserva uma tarefa por vez com lease e envia a execução ao backend autenticado do STINGER. O fechamento do aplicativo ou a perda de conexão do telefone não encerra esse processo.

## Isolamento

- Cada tarefa permanece vinculada ao `user_id` e ao identificador `owner/repository`.
- A memória técnica continua vinculada ao mesmo usuário e repositório.
- O repositório `layonelhayes-dot/comando-master` representa um único ambiente de trabalho: KSI, STINGER e KS-C não recebem chats separados entre si.
- Outros repositórios mantêm sessões próprias na KSI.

## Worker

Código: `workers/stinger-worker`

Variáveis necessárias no serviço privado de execução:

- `SUPABASE_URL`: URL do projeto Supabase ativo.
- `SUPABASE_SERVICE_ROLE_KEY`: chave privilegiada, armazenada somente no ambiente do worker.
- `STINGER_WORKER_SECRET`: segredo aleatório compartilhado com a Edge Function; nunca deve aparecer no cliente.
- `STINGER_WORKER_POLL_INTERVAL_MS`: intervalo de consulta opcional (padrão 5000 ms).

O worker não recebe tráfego de entrada e não expõe uma API pública. Ele só inicia conexões de saída para o Supabase.

## Requisitos antes da ativação

1. A migration `202612050006_stinger_durable_tasks_and_memory.sql` precisa estar aplicada ao projeto Supabase correto.
2. A Edge Function `command-center` implementa o caminho interno `worker-execute`, validando o segredo do worker, o estado da tarefa, o usuário aprovado e o número da tentativa.
3. O serviço de worker precisa receber as três variáveis obrigatórias acima por configuração segura.
4. O fluxo de criação de tarefas da KSI registra o contexto sanitizado do chat; a interface acompanha a tarefa e reconcilia uma solicitação pendente ao reabrir o repositório.
5. Os testes devem comprovar retomada após reinício, lease expirado, tentativa antiga, execução duplicada, isolamento de usuário/repositório e ausência de segredos nos logs.

## Limite operacional conhecido — execução em Edge Function

O worker persistente atualmente delega a execução completa para a Edge Function `command-center/worker-execute`. Portanto, o processo de polling é independente da KSI, mas o processamento de uma tarefa individual ainda depende do ciclo de vida da Edge Function.

Conforme os limites documentados pelo Supabase:
- O timeout de inatividade da requisição é de 150 segundos.
- O limite máximo de duração de uma instância é de 150 segundos no plano Free e 400 segundos nos planos pagos.

Isso significa que uma tarefa longa ainda pode sofrer timeout mesmo com o worker ativo. O heartbeat mantém a reserva durante a chamada, mas não remove o limite de duração do executor Edge.

### Evolução necessária antes de declarar autonomia de longa duração

1. Extrair a execução em etapas duráveis (análise, planejamento, geração, validação, publicação).
2. Persistir checkpoint e evidência após cada etapa, com transições atômicas e lease fencing.
3. Fazer o worker executar cada etapa no próprio processo Node, sem manter uma única requisição Edge aberta durante todo o trabalho.
4. Tratar falhas transitórias com backoff e tentativas limitadas; falhas permanentes devem encerrar a tarefa com evidência.
5. Testar reinício do worker em cada etapa e comprovar que uma tentativa antiga não consegue publicar ou concluir depois de perder o lease.

Até essa refatoração e os testes operacionais, esta entrega comprova a estrutura inicial de execução desacoplada da interface, não execução ilimitada nem autonomia de produção.

Referência oficial: https://supabase.com/docs/guides/functions/limits

## Segurança e efeitos externos

- O worker usa a chave privilegiada exclusivamente no servidor.
- Cada execução é vinculada ao número da tentativa; uma tentativa antiga não pode atualizar o estado de uma tentativa mais recente.
- Antes de publicar alterações no GitHub, o backend deve confirmar que a tarefa ainda pertence à tentativa ativa.
- A branch de execução deve ser determinística por tarefa para reconciliar uma interrupção ocorrida depois da criação da branch ou da Pull Request.
- Nenhuma tarefa pode mesclar PR, alterar `main`, fazer deploy de produção ou executar uma ação crítica sem a autorização explícita correspondente.

## Estado desta entrega

Esta branch implementa o consumidor de fila, o endpoint interno de execução, o vínculo com a tarefa persistida, a branch GitHub determinística e a integração inicial da interface para registrar/acompanhar tarefas. Ela depende da migration de tarefas já existente na PR #6. A migration não está aplicada no projeto Supabase ativo e nenhum serviço Render foi criado ou implantado. Portanto, o worker ainda não está operacional em produção. A sessão de chat por repositório já existe na KSI, mas seu arquivo de snapshot ainda mantém limites de retenção; histórico ilimitado e sincronização robusta entre dispositivos exigem uma etapa própria de persistência.
