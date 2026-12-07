# STINGER — execução em primeiro plano e tarefas por repositório

## Escopo atual

O STINGER executa tarefas de engenharia iniciadas explicitamente pelo usuário na KSI. A execução ocorre na própria requisição autenticada da Edge Function; a interface acompanha o resultado e mantém a tarefa registrada no Supabase.

**Não faz parte do escopo atual manter o STINGER ativo depois que a KSI é fechada.** Não provisionar worker contínuo, serviço privado, polling permanente, Render ou Railway. O código do worker existente fica preservado como implementação futura, mas não é requisito para o fluxo atual.

Para uma execução confiável, mantenha a KSI aberta até a requisição terminar. Não há garantia de continuidade se o navegador ou a conexão forem encerrados.

## Arquitetura atual

`KSI` → `command-center/task-create` → `stinger_tasks` → `command-center/task-run` → `executeDurableStingerTask` → GitHub e provedores de IA.

O fluxo `task-run`:
1. Confere que a tarefa pertence ao usuário autenticado e ao repositório selecionado.
2. Aceita somente tarefas `queued` ou `retry_wait` cujo prazo já venceu.
3. Reserva a tarefa com atualização condicional de estado, tentativa e timestamp, evitando duas execuções concorrentes.
4. Define lease com renovação periódica enquanto a requisição em primeiro plano está ativa.
5. Executa o mesmo motor de engenharia usado pelo worker e persiste checkpoints, evidências e resultado.
6. Encerra a renovação do lease quando a execução termina.

A reserva é validada novamente antes de efeitos externos e gravação final. Cancelamento remove o lease; a execução detecta a perda de propriedade antes de prosseguir.

## Isolamento e conversas

- Cada tarefa, memória e chat pertence a um `user_id` e a um identificador `owner/repository`.
- Existe um único chat por usuário e repositório; KSI, STINGER e KS-C compartilham o mesmo histórico nesse repositório.
- Chats de outros repositórios permanecem separados.
- `ksi_project_chats` armazena a conversa do repositório e `ksi_project_chat_messages` armazena mensagens ordenadas por ordinal.
- As tabelas devem possuir RLS, políticas por operação e restrição a membros KSI aprovados.
- A KSI carrega o histórico remoto paginado e grava mensagens em lotes idempotentes.
- Na reconciliação offline, transcripts contidos e caudas com sobreposição comprovada são mesclados sem duplicação.
- Quando os históricos divergem sem sequência comum comprovável, a cópia local é preservada com o marcador `KSI — CONFLITO DE SINCRONIZAÇÃO`.
- Limitação pendente: gravação remota por ordinais ainda não possui compare-and-swap/versionamento transacional para concorrência entre dispositivos; isso exige função/transação de banco pelo fluxo de schema gerenciado pelo Lovable.
- O snapshot local é fallback offline: até 50 sessões arquivadas, 60 mensagens por sessão e limite total de 1 MB.

## Painel de tarefas

- Lista até 100 registros recentes do repositório selecionado.
- Atualiza a lista a cada 15 segundos enquanto o painel está aberto.
- Permite cancelar tarefas ativas.
- Permite executar tarefas na fila, repetir falhas, retomar checkpoints e recuperar tarefas em execução quando o lease expirar ou estiver ausente.
- Exibe etapa, tentativas, erro sanitizado e link da Pull Request quando disponível.
- A listagem e o histórico não significam que exista um executor autônomo.

## Checkpoints e recuperação

A Edge Function persiste etapa e metadados sanitizados, incluindo:
- `repository_inspected`
- `files_loaded`
- `files_validated`
- `publishing_commit`
- `commit_created`
- `opening_pull_request`

Os checkpoints incluem branch-base, SHA e caminhos selecionados/alterados, respeitando o limite de 32 KB e sem armazenar credenciais.

**Retomada parcial:** quando o checkpoint registra `commit_created` ou `opening_pull_request`, a nova tentativa valida o commit imutável, confirma que seu parent corresponde à mesma branch-base e retoma a publicação/reconciliação da branch e da PR sem repetir leitura e geração de arquivos. Se a base avançou ou a branch determinística diverge do SHA salvo, a retomada é bloqueada.

**Limitação:** antes do checkpoint `commit_created`, a execução pode repetir análise, leitura, planejamento, geração e validação após interrupção. Uma execução individual permanece sujeita aos limites de duração da Edge Function; não é execução ilimitada.

## Worker contínuo — adiado

O código em `workers/stinger-worker`, a RPC de reserva global e as configurações de worker são mantidos apenas como referência para uma possível evolução futura. Não iniciar, hospedar ou configurar esse serviço no escopo atual. Nenhum segredo `STINGER_WORKER_SECRET` precisa ser configurado para o fluxo em primeiro plano.

## Schema Supabase gerenciado pelo Lovable

As migrations necessárias para tarefas, memória e histórico por repositório estão no repositório, mas a presença dos arquivos não significa que estejam aplicadas no projeto ativo.

Migrations pendentes nesta branch:
1. `202612050006_stinger_durable_tasks_and_memory.sql`
2. `202612060001_harden_ksi_database_privileges_and_rls.sql`
3. `202612060002_stinger_retry_backoff.sql`
4. `202612060003_stinger_global_queue_claim.sql`
5. `202612060004_ksi_repository_chat_history.sql`

**Não editar nem aplicar migrations manualmente.** O `AGENTS.md` determina que alterações de schema sejam solicitadas ao Lovable. Antes de ativar o fluxo no projeto real, validar schema, advisors, políticas RLS e testes de acesso em ambiente de desenvolvimento.

## Segurança e efeitos externos

- Chaves privilegiadas permanecem exclusivamente no servidor.
- Cada execução é vinculada ao usuário, tarefa, tentativa e lease.
- Antes de publicar, o backend verifica novamente a posse da tarefa.
- As alterações são publicadas em branch isolada e Pull Request; não há merge automático.
- Não alterar `main`, não mesclar PRs e não fazer deploy de produção sem autorização explícita.

## Estado conhecido desta branch

Implementado no código:
- Execução de tarefa por requisição autenticada em primeiro plano, sem depender de worker hospedado.
- Reserva condicional, lease renovável durante a requisição, cancelamento e backoff.
- Checkpoints e retomada parcial após criação de commit.
- Histórico por repositório e reconciliação offline com preservação de conflitos.
- Painel de tarefas e memória técnica.

Ainda depende de validação:
- Migrations não aplicadas no Supabase ativo.
- Testes reais de concorrência, cancelamento e interrupção da requisição.
- Validação do fluxo completo com credenciais reais e um repositório de teste.
- Retomada granular das etapas anteriores à criação do commit.

Nenhum worker pago foi provisionado, nenhuma migration foi aplicada no Supabase ativo, nenhum deploy de produção foi realizado e nenhuma alteração foi feita em `main`.
