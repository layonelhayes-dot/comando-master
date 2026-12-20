# KS-Ts · Registro de uso e estimativa de custos de IA

## Objetivo

Registrar tokens informados pelos provedores durante as operações acompanhadas pelo STINGER, apresentar um contador compacto durante a tarefa e consolidar o consumo do mês no painel do KS-Ts. A moeda de apresentação é BRL; o valor original em USD permanece disponível para conferência.

## Cobertura implementada nesta etapa

- Colaboração Multi-IA: cada participação concluída é persistida assim que o provedor retorna os dados de uso, por tarefa, provedor e fase.
- STINGER worker: os usos dos modelos chamados pelo fluxo principal de execução são acumulados por provedor e tarefa, atualizando o mesmo registro enquanto a tarefa avança.
- KS-C: a geração de especificação do aplicativo registra o uso retornado pelo provedor.
- O painel consulta o histórico do usuário autenticado e mostra o consumo do mês corrente.
- O contador flutuante recebe atualizações enquanto as colaborações e tarefas do STINGER estão em andamento.

O registro reutiliza a tabela existente `public.ksi_multi_ai_collaboration_events`. Esta etapa não cria nem aplica migrações.

## Tarifas

O valor em USD só é calculado quando as duas tarifas do provedor estão configuradas no ambiente da Edge Function:

- `KSI_CHATGPT_INPUT_USD_PER_MILLION` e `KSI_CHATGPT_OUTPUT_USD_PER_MILLION`
- `KSI_GEMINI_INPUT_USD_PER_MILLION` e `KSI_GEMINI_OUTPUT_USD_PER_MILLION`
- `KSI_CLAUDE_INPUT_USD_PER_MILLION` e `KSI_CLAUDE_OUTPUT_USD_PER_MILLION`
- `KSI_NEMOTRON_INPUT_USD_PER_MILLION` e `KSI_NEMOTRON_OUTPUT_USD_PER_MILLION`
- `KSI_DEEPSEEK_INPUT_USD_PER_MILLION` e `KSI_DEEPSEEK_OUTPUT_USD_PER_MILLION`

Se uma das tarifas estiver ausente ou inválida, os tokens continuam sendo registrados, mas o custo fica marcado como não configurado. O sistema não presume preços nem inventa custos. As variáveis atuais são por provedor, não por identificador de modelo; se um mesmo provedor usar modelos com preços diferentes, o cálculo só será confiável depois de evoluir a configuração para tarifas por modelo.

## Conversão para reais

A cotação é consultada na série PTAX de venda do Banco Central do Brasil. O painel usa a cotação válida mais recente encontrada no intervalo consultado e a aplica ao total em USD exibido.

A conversão não é uma cotação histórica por chamada. Portanto, o total em BRL pode mudar quando a PTAX mudar. O valor é uma estimativa e não substitui a fatura do provedor, impostos, IOF, taxas de cartão ou ajustes de faturamento.

## Limites conhecidos

Esta etapa não contabiliza todas as chamadas externas da aplicação. Permanecem fora do total, entre outros fluxos, geração/edição/análise de imagens, planejamento e automação de navegador, chat legado, ações avulsas de análise e reparo de PR, além de adaptadores dos agentes KNIA que não exponham seus dados de uso neste contrato. Não usar o painel como fatura final enquanto essas rotas não forem instrumentadas.

O relatório mensal consulta até 1.000 registros nesta versão. Se atingir esse limite, o painel exibe um aviso de que o total pode estar incompleto.

## Segurança e operação

- Nenhum prompt, resposta, arquivo, chave ou segredo é gravado no registro financeiro.
- As consultas filtram pelo usuário autenticado.
- O painel não realiza pagamentos nem altera limites de gastos.
- Falha ao persistir métricas não deve invalidar uma resposta de modelo já produzida.
- Nenhuma chave, secret, variável de ambiente, configuração de cobrança ou deployment é alterado por esta implementação.
- A Edge Function e o frontend ainda precisam ser aprovados e implantados separadamente antes de aparecerem no ambiente de produção.
