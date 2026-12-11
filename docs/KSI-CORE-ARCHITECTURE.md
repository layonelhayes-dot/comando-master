# KSI Core — arquitetura inicial

## Objetivo
Criar uma camada reutilizável entre a interface KSI, plugins Capacitor, persistência local, Supabase e provedores de IA.

## Camadas
- **KSI UI:** interface React existente.
- **KSI Core / Native Bridge:** único ponto de entrada para recursos nativos.
- **KSI Storage:** arquivos no diretório privado do app e Preferences para pequenos valores.
- **KSI Sync:** fila local e sincronização versionada com Supabase (próxima etapa).
- **KSI AI Gateway:** backend autenticado que conversa com OpenAI/Gemini (próxima etapa).
- **KSI Permissions:** política de capacidades; ações destrutivas/externas exigem confirmação explícita (próxima etapa).

## Capacidades nativas adicionadas
- Informações básicas do dispositivo (sem identificadores persistentes).
- Estado da conexão de rede.
- Verificação e solicitação de permissão de câmera.
- Leitura/gravação no diretório privado do aplicativo.
- Preferências locais com namespace `ksi.core`.
- Agendamento de notificações locais após permissão.

## Segurança
- Não usar chave secreta de IA no APK.
- Nunca expor service-role key do Supabase no cliente.
- Não conceder acesso amplo a arquivos/fotos automaticamente.
- O backend deve validar usuário, ferramenta, argumentos e permissões em cada chamada.
- Operações sensíveis devem solicitar confirmação dentro do KSI.
- Registrar auditoria sem guardar conteúdo privado desnecessário.

## Próximas etapas
1. Integrar a camada de permissões à UI e testes.
2. Implementar fila offline transacional (SQLite) e resolução de conflitos.
3. Criar Edge Function como gateway de IA com limites e validação.
4. Implementar execução de ferramentas por allowlist e confirmação.
5. Testar instalação, permissões, modo avião, reinício e sincronização.
