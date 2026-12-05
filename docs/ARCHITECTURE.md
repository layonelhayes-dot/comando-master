# Arquitetura funcional da KSI

## 1. Princípio central

KSI é o produto/plataforma principal. STINGER e KSI-C (também referido como KSC em algumas conversas) são componentes internos com responsabilidades diferentes e complementares. Eles não são três produtos concorrentes nem dois agentes de criação de aplicativos.

## 2. Responsabilidades

### KSI — plataforma principal
- Hospeda a experiência integrada e coordena a comunicação entre os componentes.
- Mantém contexto de projeto, sessões, persistência local e sincronização com backend quando habilitada.
- Aplica autenticação, autorização, políticas de operação e limites de segurança.
- Oferece o ambiente no qual STINGER opera e no qual os aplicativos produzidos podem ser preparados e acompanhados.

### STINGER — agente de desenvolvimento e execução
STINGER é o agente inteligente, análogo a um assistente de engenharia de software. Sua responsabilidade é conduzir o trabalho de ponta a ponta:
- entender requisitos e transformar pedidos em planos de execução;
- explorar projetos e repositórios;
- criar, editar e organizar código e arquivos;
- instalar e configurar dependências e integrações;
- identificar provedores necessários, orientar a configuração e guardar credenciais por mecanismos seguros;
- futuramente, configurar APIs e integrações pertencentes ao aplicativo que está sendo criado;
- executar testes, analisar logs, diagnosticar falhas e corrigir código;
- preparar a entrega ao KSI-C e validar o resultado do empacotamento.

STINGER não deve colocar segredos privados dentro do código-fonte, do APK, de logs ou de conversas compartilhadas. Credenciais de servidor devem permanecer em ambiente seguro; credenciais necessárias no cliente devem ser limitadas, públicas por natureza e protegidas por regras de backend. Operações críticas, destrutivas, irreversíveis ou que exponham dados continuam exigindo confirmação explícita.

### KSI-C / KSC — camada nativa baseada em Capacitor
KSI-C é a ponte de materialização nativa do projeto:
- recebe o projeto web/app produzido e validado pelo STINGER;
- compila a interface web para os assets locais do aplicativo;
- configura e sincroniza o projeto Android com Capacitor;
- integra plugins e bridges nativas permitidas;
- empacota e verifica o APK instalável;
- expõe capacidades do dispositivo somente por APIs/plugins autorizados e permissões adequadas.

KSI-C não substitui STINGER na interpretação de requisitos nem na autoria geral do código. Capacitor é a tecnologia-base usada para gerar a aplicação Android nativa a partir do projeto web e conectar funcionalidades nativas.

## 3. Fluxo-alvo de ponta a ponta

1. Usuário solicita um aplicativo ou alteração.
2. STINGER analisa o pedido, o contexto e os requisitos.
3. STINGER planeja e implementa o código e as integrações.
4. STINGER solicita/configura credenciais necessárias por fluxo privado e seguro, sem embuti-las no cliente.
5. STINGER executa testes, analisa resultados e corrige problemas.
6. STINGER entrega o projeto validado ao pipeline KSI-C.
7. KSI-C compila os assets, sincroniza Capacitor/plugins e gera o APK.
8. KSI-C verifica pacote e metadados; STINGER interpreta falhas e pode corrigir e repetir o ciclo.
9. KSI apresenta o resultado, artefatos e estado de validação.

## 4. Integrações e APIs nos aplicativos criados

Objetivo futuro: STINGER deve conseguir configurar integrações de API para cada aplicativo criado, incluindo variáveis de ambiente, endpoints, autenticação, armazenamento de segredos e testes de conectividade. A implementação deve distinguir:
- segredo de servidor: somente backend/cofre; nunca incluído no APK;
- chave pública/client-side: apenas quando o provedor a define como publicável, com escopo mínimo e restrições;
- proxy/backend: preferível quando a API exige segredo ou controle de acesso;
- configuração por projeto/aplicativo: isolamento entre aplicativos e ambientes, rotação e revogação de credenciais.

Essa capacidade só deve ser considerada concluída quando houver isolamento por app/projeto, armazenamento seguro, controle de permissões, ausência de segredos nos bundles/APKs e testes automatizados.

## 5. Critérios de avaliação

As porcentagens de progresso devem medir responsabilidades diferentes, não somar funcionalidades iguais em componentes distintos.

- **KSI:** integração da plataforma, sessões, persistência, autenticação, segurança, comunicação e operação coordenada.
- **STINGER:** autonomia de engenharia, compreensão de tarefas, edição de código, uso de ferramentas, integrações, gestão segura de credenciais, testes, diagnóstico, correção e retomada de tarefas.
- **KSI-C:** pipeline Capacitor, geração local de assets, projeto Android, plugins/bridges, permissões, persistência nativa, geração e verificação do APK, compatibilidade e testes em dispositivo.

A integração entre componentes deve ser avaliada à parte: STINGER precisa entregar um projeto que KSI-C consiga empacotar, e falhas do pacote devem poder retornar ao STINGER para correção. Um componente não recebe crédito por uma capacidade que pertence exclusivamente ao outro.

Percentuais só devem ser atualizados após auditoria do código e evidências de testes/builds. Uma compilação isolada do template nativo não prova que o pipeline completo STINGER → KSI-C → APK esteja integrado.

## 6. Estado comprovado versus objetivo

A presença de Capacitor no repositório e de workflows de APK demonstra infraestrutura de empacotamento, mas não prova, por si só, automação completa de entrega pelo STINGER. Da mesma forma, a existência de fluxos de credenciais no STINGER não prova ainda que ele configure APIs de forma isolada dentro de cada aplicativo criado. Esses objetivos devem permanecer marcados como pendentes até haver implementação e testes específicos.
