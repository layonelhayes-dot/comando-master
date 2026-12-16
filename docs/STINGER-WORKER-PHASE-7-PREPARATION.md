# STINGER Worker: preparação sem custo fixo

## Objetivo

Preparar um modo de execução pontual para validar e operar o consumidor da fila sem contratar um serviço de worker permanente. O arquivo `stinger-worker/run-once.mjs` executa exatamente um ciclo de consulta e despacho e encerra o processo. Ele reutiliza o protocolo de lease e recuperação já implementado em `worker.mjs`.

## O que esta preparação faz

- Permite executar um único ciclo em um runner Node.js 22 ou superior.
- Reutiliza as mesmas validações HTTPS, credenciais obrigatórias e segredo independente do worker.
- Não mantém processo em execução, não cria serviço externo e não configura agendamento.
- Não faz replay automático de uma tarefa quando a resposta do processamento é perdida.
- Registra somente a quantidade de tarefas despachadas, sem imprimir credenciais ou conteúdo de tarefas.

## Variáveis necessárias no ambiente servidor

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `STINGER_WORKER_SECRET`

Opcionalmente: `STINGER_WORKER_POLL_MS` e `STINGER_WORKER_LEASE_SECONDS`. Não coloque esses valores em arquivos do repositório, no APK ou no navegador.

## Validação local sem conectar ao Supabase

Na raiz do repositório:

```sh
node --check stinger-worker/worker.mjs
node --check stinger-worker/run-once.mjs
node --test stinger-worker/worker.test.mjs
```

Os testes usam respostas simuladas e não exigem credenciais nem enviam tarefas.

## Execução real (não ativada)

Somente depois da revisão da Edge Function, configuração segura das credenciais e aprovação explícita para ativação:

```sh
node stinger-worker/run-once.mjs
```

Esse comando conecta ao projeto Supabase configurado e pode despachar tarefas que já estejam aprovadas na fila. Não deve ser executado como teste de rotina sem uma tarefa de baixo risco e autorização correspondente.

## Limitações e decisão de hospedagem

Este modo pontual é uma preparação e um caminho de validação, não um worker contínuo. Um agendamento recorrente via GitHub Actions só pode ser ativado depois de integrar o workflow à branch padrão e aprovar expressamente essa mudança. Um serviço Background Worker no Render é outra opção, mas pode gerar cobrança recorrente. Nenhum serviço Render, agendamento, segredo ou deploy foi criado por esta etapa.

## Portões obrigatórios antes da ativação

1. A fase 6 precisa entregar integração essencial dos agentes, ou o STINGER deve operar com a rota atual explicitamente documentada.
2. Revisar a rota `worker-process`, o gate `STINGER_ASYNC_WORKER_ENABLED` e a validação das credenciais.
3. Confirmar as três migrações já aplicadas no projeto correto, sem reaplicá-las.
4. Definir o ambiente de hospedagem e o custo máximo aceitável.
5. Configurar os segredos exclusivamente no ambiente servidor.
6. Executar um ciclo com uma tarefa de baixo risco aprovada e conferir estado, logs e evidências.
7. Só então avaliar execução recorrente e monitoramento.

**Estado:** preparado em código; não provisionado, não configurado e não ativado.
