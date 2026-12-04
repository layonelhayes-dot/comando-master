# KSIC — Plano de conclusão dos oito pilares

**Produto:** KSI — Kinetic Solutions Interface  
**Componente interno:** KSIC  
**Princípio arquitetural:** KSIC é uma ferramenta interna do KSI. Não é um segundo aplicativo nem o host que executa o próprio KSI.

## 1. Runtime e módulos
**Estado:** fundação existente. Runtime com boot/stop, registry, dependências, capacidades e health checks. Próximos itens: eventos, permissões por capacidade, erros estruturados, isolamento e testes de ciclo de vida.

## 2. Host Android independente
**Estado:** ponte KSI de primeira parte existe, mas está instalada no projeto Android gerado pelo Capacitor. Próximos itens: projeto Android host próprio, Activity, WebView lifecycle, navegação, intents, deep links, file chooser, back handling, bridge e migração segura de dados. Não remover Capacitor antes de paridade validada.

## 3. APIs nativas
**Estado:** device, rede, armazenamento e arquivos já têm caminho KSI; câmera e notificações ainda dependem de compatibilidade Capacitor em fluxos importantes. Próximos itens: câmera nativa robusta, notificações, localização, sensores, áudio, vibração, compartilhamento e permissões em tempo de execução.

## 4. Motores de APK
**Estado:** pipeline híbrido do KSI e template Kotlin/Android Views independente de WebView. O KSIC App Builder agora configura duas telas nativas, textos, cor, botão de ação e navegação de ida/volta. O template mantém contador funcional em SharedPreferences, sem WebView ou Capacitor. O workflow valida entradas e compila APK debug. Ainda faltam especificações arbitrárias com quantidade dinâmica de telas/fluxos, formulários e modelos de dados, integração Supabase por app gerado, módulos e permissões declarativas completas, assinatura release, testes instrumentados e orquestração completa pelo STINGER.

## 5. Módulos instaláveis
**Estado:** registry em memória. Próximos itens: manifesto, catálogo, pacote versionado, hash/assinatura, resolução de dependências, instalação, atualização, remoção, rollback e migrações. Código executável deve ser assinado e limitado por capabilities; extensões nativas exigem novo APK.

## 6. Segurança e isolamento
**Estado:** ponte Android tem allowlist, validação de origem e limite de payload; não existe ainda sandbox completa por app. Próximos itens: storage por app, origem isolada, CSP, permissões concedidas/revogadas, verificação de pacotes, trilha de auditoria e testes de abuso. Apps dentro do mesmo APK/UID não ganham isolamento de segurança do sistema operacional; UID separado exige APK/processo instalado separadamente.

## 7. SDK
**Estado:** API inicial `ksi` exportada. Próximos itens: pacote SDK versionado, documentação, tipos estáveis, eventos, permissões, erros, scaffolding e exemplos híbridos/nativos.

## 8. Diagnósticos
**Estado:** serviço inicial read-only em `runKsiDiagnostics`. Próximos itens: tela no KSI, logs, status por módulo/API, Supabase/outbox, testes sob demanda de hardware, exportação de relatório e diagnóstico de build.

## Incrementos implementados nesta etapa

- O cofre Supabase possui a ação `integration-test`: a Edge Function recupera e descriptografa as credenciais somente no servidor, valida o endpoint Auth do projeto e devolve apenas o resultado/status, nunca os valores secretos.
- O módulo frontend `testProjectSupabaseIntegration` chama essa verificação sem expor as credenciais.
- O deploy configura `KSI_ALLOWED_EMAIL` como segredo da Edge Function para que a autorização administrativa fail-closed funcione após a implantação.
- O KSIC Builder apresenta histórico de compilações, estados e links para as execuções/artefatos no GitHub Actions.
- O gerador nativo foi expandido de uma tela para duas telas Android Views configuráveis, com navegação, botão de ação configurável e contador local persistido.
- O workflow do APK valida os limites e formatos dos novos campos antes de compilar.

## Controles de acesso e validação CI

- As ações privilegiadas do Command Center (leitura/dispatch GitHub, análise e execução de alterações) exigem o e-mail configurado em `KSI_ALLOWED_EMAIL` e e-mail confirmado na sessão Supabase; contas comuns ou não verificadas não podem disparar builds nem modificar o repositório central.
- As chamadas Gemini usam o cabeçalho `x-goog-api-key`; a chave não é mais colocada na URL da requisição, reduzindo exposição em logs e rastreamento HTTP.
- O workflow de validação é disparado automaticamente em pushes da branch `android/local-native-app`, além de PRs e execução manual.
- O deploy falha se a chave de serviço do Supabase estiver ausente, pois o cofre criptografado depende dessa credencial server-side. O workflow aceita os aliases de secret já suportados pela Edge Function.
- A validação anterior passou na execução `47245838904` para o commit `9a70406862e2836521864bd2dcf94e46167d77ea`, incluindo testes/build web e compilação do template Android anterior.
- O deploy da Edge Function Command Center passou na execução `47245838774` para o mesmo commit.
- A nova implementação de duas telas está em validação CI nas execuções `47246614224` (APK nativo) e `47246614236` (testes/build web e compilação Android). Ainda não deve ser considerada aprovada até ambas concluírem.
- CI e deploy não comprovam instalação/execução em aparelho físico, uso real de hardware ou assinatura de release.
- O PR #5 continua aberto para revisão; não foi mesclado nesta etapa.

## Próximas entregas prioritárias

1. Evoluir de duas telas fixas para especificação declarativa com quantidade dinâmica de telas, navegação, ações, formulários e modelos de dados.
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
