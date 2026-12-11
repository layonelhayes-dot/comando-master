# KSI Core — estado e arquitetura
**Revisão:** 2026-12-11  
**Escopo:** camada comum entre a interface KSI, recursos nativos, persistência, Supabase e provedores de IA.

## Camadas e estado

- **KSI UI — implementada:** interface React/TanStack, sessões por projeto, catálogo de plugins, cofres separados e rotas de diagnóstico/build.
- **KSI Core / Native Bridge — parcialmente implementada:** ponte Capacitor Android e adaptador Tauri Windows com allowlists e limites de entrada; instalação e comportamento em hardware real ainda precisam de validação.
- **KSI Storage — parcialmente implementada:** arquivos e preferências em armazenamento privado local. Persistência em hardware, reinício, recuperação e testes multiplataforma ainda precisam ser concluídos.
- **KSI Sync — planejada:** fila offline transacional, sincronização versionada com Supabase e resolução de conflitos ainda não estão implementadas como fluxo completo.
- **KSI AI Gateway — implementada no backend:** Edge Function Command Center autenticada com roteamento de provedores e limites de request. A inferência real com as credenciais do owner ainda requer validação; a recuperação do bundle implantado falhou nesta auditoria, portanto a paridade exata entre produção e branch precisa ser confirmada.
- **KSI Permissions — parcialmente implementada:** owner-only com verificação server-side e aprovações de uso único para execução de repositório. A política granular de capacidades por módulo/app ainda precisa ser integrada de ponta a ponta.

## Capacidades nativas presentes no código

- Informações básicas do dispositivo sem identificadores persistentes.
- Estado da conexão de rede.
- Verificação e solicitação de permissão de câmera.
- Leitura/gravação no diretório privado do aplicativo.
- Preferências locais com namespace `ksi.core`.
- Recursos de câmera e armazenamento através das bridges nativas permitidas.
- Notificações Windows permanecem dependentes da sessão WebView; não equivalem a notificações nativas persistentes do sistema operacional.

## Segurança

- Não colocar chaves privadas de IA no APK ou bundle cliente.
- Nunca expor service-role/secret key do Supabase no cliente.
- Não conceder acesso amplo a arquivos/fotos automaticamente.
- Validar usuário, ferramenta, argumentos, permissões e escopo no backend.
- Operações críticas exigem confirmação explícita; execução de repositório também exige aprovação server-issued de uso único.
- Registrar evidências sem guardar conteúdo privado ou credenciais desnecessárias.

## Próximas etapas

1. Implementar fila offline transacional com SQLite, idempotência e resolução de conflitos.
2. Completar a matriz de capacidades e grants por app/módulo, incluindo revogação.
3. Validar o gateway de IA com provedores reais sem expor chaves.
4. Testar instalação, permissões, modo avião, reinício, persistência e sincronização em dispositivos físicos.
5. Comparar o código implantado do Command Center com a versão versionada e validar migrations/RLS.
