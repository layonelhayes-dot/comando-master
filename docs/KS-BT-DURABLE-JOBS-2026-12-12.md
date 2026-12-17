# KS-BT — contrato de tarefas duráveis

**Estado:** contrato de domínio implementado; ainda não conectado a tabela, RPC, worker ou interface.
**Data:** 2026-12-12

## Objetivo

Definir a máquina de estados e as garantias necessárias antes de conectar o KS-BT a uma fila persistente. O contrato está em `src/lib/specialists/ks-bt-jobs.ts`.

## Identidade imutável

Cada tarefa carrega:
- UUID da tarefa e UUID do proprietário;
- repositório `owner/repository`;
- SHA exato de 40 caracteres do commit;
- digest SHA-256 do plano de execução;
- tentativas atuais e limite máximo (1–5);
- datas de criação, disponibilidade e atualização;
- estado, lease token e expiração quando em execução;
- resultado normalizado vinculado ao mesmo repositório e SHA.

O plano não pode ser alterado depois da criação da tarefa. Mudança de plano ou SHA deve gerar uma nova tarefa.

## Estados

| Estado | Significado |
|---|---|
| `queued` | Aguardando disponibilidade e claim |
| `running` | Worker possui lease exclusivo |
| `completed` | Execução terminou e resultado foi validado |
| `failed` | Falha conhecida e finalizada |
| `cancelled` | Cancelada antes de iniciar ou após pedido cooperativo |
| `needs_review` | Lease expirou; resultado pode ser incerto e requer análise |

## Garantias implementadas

- Claim só aceita tarefas `queued`, disponíveis e abaixo do limite de tentativas.
- Cada claim recebe UUID lease token novo e expiração limitada (60–900 s).
- Heartbeat e finalização exigem o mesmo token e lease ainda válido.
- Cancelamento de tarefa na fila é terminal; cancelamento em execução é um pedido cooperativo para o worker.
- Se o worker terminar após pedido de cancelamento, o estado final permanece `cancelled`.
- Lease expirado transita para `needs_review`, nunca para fila automaticamente.
- Requeue exige estado `failed`, tentativas restantes e aprovação explícita do proprietário.
- Tarefa `needs_review` não pode ser reexecutada por esse caminho.
- Resultado final precisa corresponder ao repositório e ao SHA originais.

## Integração KNIA / STINGER (2026-12-17)

O KSI Test Engineer agora prepara um envelope de encaminhamento KS-BT com:
- UUID do job vinculado à tarefa STINGER e ao proprietário;
- repositório e SHA imutáveis;
- plano de testes estruturado e validado;
- digest SHA-256 determinístico do payload completo;
- estado explícito `prepared_not_enqueued` e execução `not_started`.

O envelope é persistido no checkpoint de progresso STINGER, sem alegar que um job foi criado na fila KS-BT. A fila, o worker isolado, o armazenamento de artefatos e o verificador criptográfico de produção ainda não existem neste ambiente. O estado deve permanecer bloqueado até que esses serviços sejam implementados e homologados. Checkpoints após a convocação dos agentes não são seguros para replay automático.

## Próxima integração

1. Criar a migration pelo Supabase CLI em ambiente de desenvolvimento e revisar o SQL antes de qualquer aplicação.
2. Criar tabela privada `ks_bt_jobs`, índices de fila e funções RPC transacionais de claim/heartbeat/finalização.
3. Restringir execução e leitura de fila a `service_role`; a UI consulta somente tarefas próprias por Edge Function autenticada.
4. Criar endpoint interno com autenticação dupla, lease token e validação do digest do plano.
5. Implementar worker dedicado que faz checkout do SHA, staging, execução Docker, coleta de evidências e limpeza.
6. Só considerar uma execução aprovada quando relatórios de framework coletados separadamente, build e segurança forem vinculados ao mesmo SHA. Resumos extraídos do console são diagnósticos e vêm marcados como `attested: false`.

**Não operacional:** nenhum banco, migration, worker, secret, container, registry ou serviço externo foi criado ou ativado por este contrato.
