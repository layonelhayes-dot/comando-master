# KSI Native Intelligence Architecture (KNIA)

**Status:** fundação arquitetural implementada na PR #62, sem integração com o executor em produção.

## Decisão de arquitetura

A KSI possui agentes especializados próprios. GPT/OpenAI e NVIDIA Nemotron são motores substituíveis que fornecem raciocínio; não definem a identidade nem as permissões dos agentes. O STINGER continuará responsável por planejar, aprovar e executar operações.

## Contratos implementados

- Registro tipado dos agentes-piloto `ksi-programmer` e `ksi-test-engineer`.
- Identidade, especialidade, instruções, tarefas aceitas, motores preferidos, permissões e namespace de memória próprios.
- Contrato de motor intercambiável, com seleção determinística e fallback explícito.
- Contrato de memória isolado por agente, usuário e projeto.
- Filtragem básica de conteúdo com aparência de credencial antes de incluir memória no contexto.
- Limites de tamanho, validação de escopo e respostas de motor.
- Nenhuma ferramenta é executada: `toolsEnabled=false`. O agente só produz análise/propostas nesta fase.

## Fluxo

1. STINGER seleciona um agente e um tipo de tarefa.
2. A política do agente valida a tarefa e define a ordem permitida de motores.
3. A memória é carregada no escopo do agente, usuário e projeto.
4. O primeiro motor disponível recebe instruções e contexto.
5. Se falhar, o próximo motor permitido é tentado e o fallback fica registrado no resultado.
6. O agente retorna uma proposta. STINGER continua responsável por aprovação, ferramentas, execução e evidências.

## Limites deliberados

- Nenhuma chamada real à OpenAI ou NVIDIA é ativada nesta fase.
- Nenhuma chave de API é criada, lida ou alterada.
- Nenhum modelo é treinado localmente.
- O contrato de memória é uma interface; ainda não há adaptador persistente conectado.
- Agentes não podem executar ferramentas nem alterar repositórios.
- A implementação antiga Multi-IA permanece intacta para evitar quebrar chamadas existentes; a migração será feita em etapa controlada depois de mapear todos os consumidores.

## Validação

Testes Deno cobrem registro, permissões, incompatibilidade de tarefas, fallback, isolamento de memória, filtragem básica de credenciais e indisponibilidade de motores. A CI da PR #62 também executa verificação de tipos do novo módulo.

## Próxima etapa

Fase 6: implementar os agentes-piloto com adaptadores reais de motores, memória persistente e ferramentas restritas em sandbox. Nenhuma execução externa será liberada sem aprovação do STINGER.
