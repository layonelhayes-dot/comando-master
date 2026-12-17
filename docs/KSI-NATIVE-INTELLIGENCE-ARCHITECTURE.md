# KSI Native Intelligence Architecture (KNIA)

**Status em 17/12/2026:** agentes-piloto, memória persistente, ferramentas especializadas e coordenação integrada ao fluxo de execução do STINGER implementados na PR #62. A convocação real dos agentes permanece desabilitada por padrão até autorização explícita de custos e ativação controlada.

## Decisão de arquitetura

A KSI possui agentes especializados próprios. GPT/OpenAI e NVIDIA Nemotron são motores substituíveis que fornecem raciocínio; não definem a identidade nem as permissões dos agentes. O STINGER planeja, coordena, aprova e executa operações.

## Agentes-piloto

- **KSI Programmer:** lê arquivos selecionados em uma revisão imutável, analisa requisitos e propõe alterações completas vinculadas ao SHA original. Não escreve no GitHub; entrega propostas ao STINGER, que aplica suas próprias validações e controles de aprovação.
- **KSI Test Engineer:** recebe a intenção de implementação e os caminhos propostos, produz um plano estruturado de testes e distingue planejamento de execução. Só pode aceitar resultado de execução quando o verificador confiável do KS-BT validar a evidência assinada.
- **KS-BT:** componente independente de testes que fornece a infraestrutura de execução. A KNIA consome seu contrato; a integração não equivale à conclusão ou ao provisionamento do KS-BT.

## Contratos implementados

- Registro tipado dos agentes, identidade, especialidade, instruções, tarefas aceitas, motores preferidos, permissões e namespace de memória.
- Adaptadores intercambiáveis para OpenAI e NVIDIA Nemotron, com fallback explícito.
- Memória Supabase isolada por agente, usuário e projeto, com limite de retenção e filtragem de credenciais.
- Ferramentas do Programmer para leitura GitHub em SHA imutável e propostas sem escrita.
- Ferramentas do Test Engineer para plano estruturado, leitura controlada e validação de evidências do KS-BT.
- Coordenador STINGER com sequência determinística Programmer → Test Engineer, escopo vinculado à tarefa/repositório/SHA e bloqueio de propostas que indiquem escrita.
- Registro de metadados dos agentes no resultado/evidência da tarefa STINGER e no corpo da Pull Request.

## Fluxo integrado

1. STINGER valida a tarefa persistida, aprovação consumida, usuário, projeto, branch, SHA e lease.
2. O planejador existente seleciona arquivos reais e os lê integralmente.
3. Quando a feature gate estiver explicitamente habilitada, STINGER convoca o KSI Programmer.
4. Programmer retorna propostas de arquivos vinculadas aos SHAs lidos, sem escrever no GitHub.
5. STINGER valida as propostas e as entrega ao KSI Test Engineer para planejar cenários positivos, negativos, regressivos, limites e segurança.
6. Test Engineer retorna um plano, não uma alegação de execução.
7. STINGER aplica os validadores existentes, prepara a alteração e publica somente pela branch isolada e Pull Request já protegidas pela aprovação do proprietário.
8. O resultado registra os motores, modelos, resumo da proposta, caminhos, quantidade/categorias de testes planejados e estado de execução.
9. A execução real de testes só poderá ser reconhecida após integração operacional do KS-BT e verificação criptográfica da evidência.

## Ativação e custos

- A convocação dos agentes exige duas condições simultâneas: `STINGER_NATIVE_AGENTS_ENABLED=true` e `STINGER_NATIVE_AGENTS_COST_APPROVED=true`.
- Ausência de qualquer variável ou qualquer valor diferente de `true` mantém o fluxo KNIA desativado e não adiciona chamadas de modelo.
- A segunda variável representa autorização explícita do proprietário para o custo adicional dos agentes; a implementação não configura nenhuma das duas.
- A implementação não altera secrets nem ativa a variável.
- Ativar a feature gate pode gerar chamadas adicionais a OpenAI/Nemotron e exige autorização explícita do proprietário.
- A memória persistente depende da migração `202612160001_ksi_native_agent_memory.sql` estar aplicada no ambiente alvo. A migração ainda não foi aplicada ao Supabase principal.
- Nenhuma chamada paga real foi feita durante a implementação desta integração.

## Limites operacionais

- O agente de testes pode planejar, mas não executar testes reais enquanto não houver adapter KS-BT operacional e verificador de evidência provisionado.
- O sandbox KS-BT atual não é considerado prova de execução atestada apenas por mensagens de console.
- Nenhuma Edge Function foi publicada; nenhum worker STINGER foi provisionado ou ativado.
- Nenhuma secret, chave ou configuração de produção foi criada ou alterada.
- A PR #62 permanece draft, aberta e sem merge; `main` permanece intacta.
- A integração ainda precisa passar pela CI final, auditoria integral e, futuramente, homologação controlada com chamadas de modelos explicitamente autorizadas.

## Próxima validação

Concluir a auditoria integral da fase 6.6, incluindo type-check do Command Center, testes de coordenação, testes gerais, build, varredura de segurança e validação de banco descartável. Depois, revisar com o proprietário se a ativação da feature gate e as chamadas reais estão autorizadas.
