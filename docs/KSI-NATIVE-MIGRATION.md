# KSI — migração para Android nativo

## Objetivo

Migrar a aplicação KSI de React/TypeScript executada em WebView (Capacitor) para uma aplicação Android nativa em Kotlin + Jetpack Compose. O projeto Capacitor permanece preservado durante todo o processo e só poderá ser descontinuado depois da validação funcional da versão nativa.

## Branches

- Base preservada: `android/local-native-app`
- Migração nativa: `android/native-kotlin`

## Auditoria inicial do código atual

| Área | Implementação atual | Trabalho na versão nativa |
|---|---|---|
| Interface principal | `src/routes/index.tsx` (React/TanStack Router) | Recriar telas e estados em Compose |
| Login e recuperação | `src/components/KsiAuthGate.tsx` | Migrar login, sessão, allowlist do administrador e recuperação |
| Supabase | `src/integrations/supabase/client.ts` | Criar cliente Android seguro com chave publicável e sessão persistente |
| Comandos e agentes | `src/lib/command-executor.ts` | Reproduzir chamadas autenticadas à Edge Function `command-center` |
| Core de dispositivo | `src/lib/ksi-core/native.ts` | Implementar APIs Android nativas (Device, Network, Camera, Files, Notifications) |
| Persistência | `src/lib/ksi-persistence.ts` | Implementar DataStore/Room, outbox transacional e sincronização |
| Backend | `supabase/functions/command-center/index.ts` | Reutilizar endpoints e contratos existentes; manter segredos no servidor |
| Identidade visual | `branding/ksi-logo.svg`, `src/styles.css` | Recriar tema e recursos gráficos em Compose |

## Regras de segurança e compatibilidade

- Não embutir tokens pessoais, chaves secretas de IA ou Supabase service-role no APK.
- Usar apenas a chave publicável do Supabase no cliente.
- Preservar a validação de usuário administrador e as políticas do backend.
- Manter as operações de GitHub/OpenAI/Gemini no backend autenticado.
- Nunca apagar ou sobrescrever a versão Capacitor durante a migração.
- Não declarar um módulo migrado até passar por testes unitários e de integração.
- Planejar migração de sessão e snapshot com leitura compatível; não presumir que a sessão WebView será automaticamente compartilhada com o app nativo.

## Etapas

1. Criar e compilar a fundação Kotlin/Compose (em andamento).
2. Implementar autenticação Supabase e recuperação de senha.
3. Recriar navegação, estados e interface da central de comando.
4. Integrar chat Gemini/ChatGPT, análise, execução aprovada e alertas.
5. Migrar armazenamento local e sincronização offline.
6. Implementar câmera, arquivos, notificações e estado de rede com APIs Android.
7. Adicionar testes automatizados, gerar APK de teste e validar no aparelho.
8. Só após aceite funcional, planejar a substituição do app anterior.

## Estado atual

- [x] Branch de migração isolada criada.
- [x] Projeto Gradle Android independente criado.
- [x] Manifesto e Activity Android nativa criados.
- [x] Primeira tela Jetpack Compose criada.
- [ ] Build Android validado em CI.
- [ ] Autenticação Supabase nativa.
- [ ] Migração dos módulos e testes de paridade.
