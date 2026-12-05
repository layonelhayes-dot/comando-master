# KS-C — Plano de conclusão dos oito pilares

**Produto:** KSI — Kinetic Solutions Interface  
**Componente interno:** KS-C  
**Princípio arquitetural:** KS-C é uma ferramenta interna do KSI. Não é um segundo aplicativo nem o host que executa o próprio KSI.

## 1. Runtime e módulos
**Estado:** runtime com boot/stop, registry, dependências, capacidades, health checks e barramento de eventos em memória. O SDK expõe `ksi.events.on/emit`; eventos de ciclo de vida incluem `runtime.starting/ready/degraded/stopped` e `module.starting/ready/degraded`. O barramento valida nomes, limita 100 listeners por evento, permite unsubscribe e isola exceções de listeners. O manifesto valida capacidades e rejeita solicitações duplicadas; o SDK oferece `createKsiScopedApi(grantedCapabilities)`, que bloqueia chamadas não concedidas no nível da API. Próximos itens: origem confiável das concessões, erros estruturados, isolamento e testes de ciclo de vida.

## 2. Host Android independente
**Estado:** ponte KSI de primeira parte existe, mas está instalada no projeto Android gerado pelo Capacitor. Próximos itens: projeto Android host próprio, Activity, WebView lifecycle, navegação, intents, deep links, file chooser, back handling, bridge e migração segura de dados. Não remover Capacitor antes de paridade validada.

## 3. APIs nativas
**Estado:** device, rede, armazenamento e arquivos já têm caminho KSI; câmera e notificações ainda dependem de compatibilidade Capacitor em fluxos importantes. As gravações de arquivos no host e no plugin usam substituição atômica e limite por bytes UTF-8. Próximos itens: câmera nativa robusta, notificações, localização, sensores, áudio, vibração, compartilhamento e permissões em tempo de execução.

## 4. Motores de APK
**Estado:** pipeline híbrido do KSI e template Kotlin/Android Views independente de WebView. O KS-C App Builder agora aceita especificação JSON declarativa de 1 a 12 telas, com IDs únicos, tela inicial, títulos, mensagens, até 8 ações por tela e navegação entre telas. O runtime Kotlin renderiza as telas com Android Views, suporta campos de formulário declarativos (até 12 por tela), validação de obrigatoriedade e limite de caracteres, persistência local em SharedPreferences e ações de salvar/limpar formulário, navegar, incrementar e zerar contador. O workflow valida o JSON (tamanho, limites, IDs, destinos e tipos de ação) antes de gerar asset e compilar APK debug. Ainda faltam formulários e modelos de dados arbitrários, integração Supabase por app gerado, módulos e permissões declarativas completas, assinatura release, testes instrumentados e orquestração completa pelo STINGER.

## 5. Módulos instaláveis
**Estado:** registry em memória. Próximos itens: manifesto, catálogo, pacote versionado, hash/assinatura, resolução de dependências, instalação, atualização, remoção, rollback e migrações. Código executável deve ser assinado e limitado por capabilities; extensões nativas exigem novo APK.

## 6. Segurança e isolamento
**Estado:** ponte Android tem allowlist, validação de origem e limite de payload; o transporte também limita chamadas simultâneas pendentes e as gravações locais preservam o arquivo anterior quando a substituição falha. Não existe ainda sandbox completa por app. Próximos itens: storage por app, origem isolada, CSP, permissões concedidas/revogadas, verificação de pacotes, trilha de auditoria e testes de abuso. Apps dentro do mesmo APK/UID não ganham isolamento de segurança do sistema operacional; UID separado exige APK/processo instalado separadamente.

## 7. SDK
**Estado:** API inicial `ksi` exportada, com fachada opcional `createKsiScopedApi` para restringir APIs por permissões explicitamente concedidas. Próximos itens: pacote SDK versionado, fonte confiável das concessões, documentação, tipos estáveis, erros, scaffolding e exemplos híbridos/nativos.

## 8. Diagnósticos
**Estado:** serviço read-only em `runKsiDiagnostics` verifica runtime, ponte nativa, integridade do registry/dependências e conectividade. Próximos itens: tela no KSI, logs, status detalhado por API, Supabase/outbox, testes sob demanda de hardware, exportação de relatório e diagnóstico de build.

## Incrementos implementados nesta etapa

- O cofre Supabase possui a ação `integration-test`: a Edge Function recupera e descriptografa as credenciais somente no servidor, valida o endpoint Auth do projeto e devolve apenas o resultado/status, nunca os valores secretos.
- O módulo frontend `testProjectSupabaseIntegration` chama essa verificação sem expor as credenciais.
- O deploy configura `KSI_ALLOWED_EMAIL` como segredo da Edge Function para que a autorização administrativa fail-closed funcione após a implantação.
- O KS-C Builder apresenta histórico de compilações, estados e links para as execuções/artefatos no GitHub Actions.
- O gerador nativo passou de duas telas fixas para um renderer Kotlin baseado em especificação JSON, aceitando 1–12 telas e navegação declarativa.
- O KS-C Builder agora inclui editor JSON, validação no cliente e envio da especificação ao workflow de build.
- O workflow valida a estrutura e os limites da especificação no servidor de CI antes de escrever o asset Android e compilar o APK.
- Ações locais suportadas nesta etapa: navegar, incrementar contador, zerar contador, salvar e limpar formulários; contador e campos ficam em SharedPreferences do aplicativo gerado.

## Controles de acesso e validação CI

- As ações privilegiadas do Command Center (leitura/dispatch GitHub, análise e execução de alterações) exigem o e-mail configurado em `KSI_ALLOWED_EMAIL` e e-mail confirmado na sessão Supabase; contas comuns ou não verificadas não podem disparar builds nem modificar o repositório central.
- As chamadas Gemini usam o cabeçalho `x-goog-api-key`; a chave não é mais colocada na URL da requisição, reduzindo exposição em logs e rastreamento HTTP.
- O executor STINGER limita cada arquivo gerado a 100 KB e o patch completo a 300 KB, bloqueia caminhos fora das raízes permitidas e rejeita conteúdo com padrões conhecidos de credenciais e chaves privadas antes de criar blobs/PR.
- O barramento de eventos KS-C possui testes automatizados para entrega, unsubscribe, limite de listeners, validação de nomes e isolamento de falhas.
- O transporte TypeScript do host KSI agora aplica allowlist local dos seis métodos suportados, valida objeto de argumentos e limita mensagens a 160 KB antes de enviar ao Android; testes cobrem método desconhecido e payload excessivo.
- O registro de módulos KSI valida em runtime a allowlist de capabilities e rejeita dependências duplicadas, além de validar ciclos e referências ausentes; testes automatizados cobrem os novos bloqueios.
- O manifesto de apps KS-C rejeita capabilities desconhecidas e duplicadas; o validador de builds rejeita entradas nulas/malformadas sem lançar exceções inesperadas.
- O SDK KS-C inclui uma fachada de API com checagem de capabilities em cada chamada, para o host entregar apenas permissões concedidas ao aplicativo.
- O transporte nativo limita a 64 chamadas simultâneas pendentes; os testes/validações de build agora cobrem as novas regras de manifesto e solicitações inválidas.
- As gravações de arquivos no host KSI e no plugin Capacitor passaram a usar substituição atômica e limites medidos em bytes UTF-8, preservando o arquivo anterior se a nova gravação falhar.
- O STINGER agora trata o conteúdo do repositório como entrada não confiável, só pode editar arquivos cujo conteúdo completo foi fornecido ao modelo (arquivos truncados são excluídos do contexto editável) e só pode criar arquivos novos dentro de `src/`; também rejeita respostas de arquivo malformadas, conteúdo vazio e bytes NUL antes de criar blobs.
- O workflow de validação é disparado automaticamente em pushes da branch `android/local-native-app`, além de PRs e execução manual.
- O deploy falha se a chave de serviço do Supabase estiver ausente, pois o cofre criptografado depende dessa credencial server-side. O workflow aceita os aliases de secret já suportados pela Edge Function.
- A validação anterior passou na execução `47245838904` para o commit `9a70406862e2836521864bd2dcf94e46167d77ea`, incluindo testes/build web e compilação do template Android anterior.
- O deploy da Edge Function Command Center passou na execução `47245838774` para o mesmo commit.
- O template Kotlin teve removida uma declaração duplicada de `onBackPressed`, causa identificada da falha de compilação anterior.
- As alterações mais recentes de runtime, SDK, diagnósticos, validação de manifesto, gravação atômica e guardrails do STINGER aguardam a conclusão dos workflows associados ao commit atual; não considerar aprovadas até CI verde.
- CI e deploy não comprovam instalação/execução em aparelho físico, uso real de hardware ou assinatura de release.
- O PR #5 continua aberto para revisão; não foi mesclado nesta etapa.

## Próximas entregas prioritárias

1. Expandir a especificação declarativa com modelos de dados locais, operações CRUD e componentes visuais adicionais.
2. Criar testes automatizados/instrumentados do template e executar testes em emulador e aparelho real.
3. Implementar persistência isolada por aplicativo gerado e sincronização Supabase com credenciais server-side.
4. Completar APIs nativas e permissões em tempo de execução (câmera, notificações, localização, sensores, áudio, vibração e compartilhamento).
5. Evoluir o runtime e o registry para módulos versionados, assinados, instaláveis e auditáveis.
6. Completar o SDK versionado e a interface de diagnósticos.
7. Concluir a orquestração STINGER para planejar, executar, testar, corrigir e verificar builds com trilha de auditoria.
8. Criar assinatura release com secrets protegidos e validar instalação, atualização, migração e rollback.

## Critérios de conclusão

- Builds híbridos e nativos independentes reproduzíveis.
- Instalação, atualização e assinatura verificadas.
- Testes automatizados e instrumentados.
- Validação física em Android real para câmera, notificações, sensores, armazenamento, offline e ciclo de vida.
- Nenhuma remoção de compatibilidade antes de testes de regressão e migração sem perda.
- Segredos de assinatura e credenciais apenas em secrets/servidor, nunca no APK ou repositório.

"100%" significa todos os critérios de aceitação aprovados em CI e em dispositivos reais suportados; um APK compilado não prova funcionamento de hardware.
