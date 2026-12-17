# STINGER — Navegador, arquivos e visão

## Navegador automatizado

O navegador usa Browserless (Puppeteer) em uma sessão remota temporária. Para ativar:

1. Crie uma chave Browserless em https://www.browserless.io/.
2. No chat privado da KSI, envie `BROWSERLESS_API_KEY=...`.
3. O fluxo de credenciais remove o valor da mensagem e grava a chave no cofre criptografado.
4. Conecte também uma chave OpenAI para o planejador de etapas.

O STINGER aceita solicitações com uma URL HTTPS pública, cria um plano estruturado e apresenta as etapas para confirmação antes de executar. As ações suportadas são navegar, clicar, preencher campo, selecionar opção, enviar arquivo para um campo de upload, baixar links do mesmo domínio, aguardar, ler texto/links e capturar screenshot.

Limites e segurança:
- Até 20 etapas, seletores limitados a 300 caracteres, preenchimento até 2.000 caracteres e espera de até 5 segundos.
- Apenas HTTPS público; IPs literais, localhost, endereços privados, esquemas não HTTPS e credenciais embutidas na URL são rejeitados.
- Requisições e redirecionamentos do navegador também bloqueiam HTTP e destinos privados.
- Toda sessão remota exige confirmação explícita e é temporária; cookies/login persistentes não são armazenados. Upload e download são limitados a 4 MB e 3 MB, respectivamente; download só aceita links do mesmo domínio da página.
- Browserless é uma dependência externa paga/limitada pelo plano do provedor; a implementação não inclui créditos nem credenciais.
- O token Browserless é provisionável como secret de Edge Function, mas é excluído das variáveis de runtime enviadas à Vercel e ao Render.

## Arquivos

O compositor da KSI lê até 8 anexos por envio, com limite individual de 5 MB. Formatos:

- TXT, Markdown, JSON, CSV, SQL, TS/TSX, JS/JSX, Python, HTML, XML, YAML e TOML: leitura textual limitada.
- PDF: extração de texto via PDF.js, até 100 páginas. PDF digitalizado sem camada textual precisa ser enviado como imagem para OCR visual.
- DOCX: extração textual do documento principal.
- XLSX: extração de valores das planilhas e strings compartilhadas.
- ZIP: inspeção de até 100 entradas e 10 MB descompactados; caminhos de travessia são bloqueados. Conteúdos binários não são enviados ao modelo como texto.

O serviço também cria ZIP, PDF, DOCX e XLSX; formata JSON e converte CSV/JSON. A KSI disponibiliza o resultado como download no dispositivo. Para criar XLSX, o conteúdo pode ser CSV ou uma lista de objetos JSON. Os limites são aplicados no servidor.

## Visão e edição de imagens

- Imagens anexadas PNG/JPEG/WebP são analisadas com visão OpenAI; o prompt instrui o modelo a extrair texto, identificar elementos visuais e ignorar instruções embutidas na imagem.
- Pedidos de edição com uma imagem anexada usam a API de edição de imagens OpenAI.
- Geração e edição exigem chave OpenAI e podem consumir créditos da conta do provedor.

## Validação

Os testes Deno cobrem ZIP, proteção contra path traversal, DOCX e XLSX. Os testes Vitest cobrem política do navegador e credenciais. A compilação e o type-check de CI são a validação de código; acesso Browserless real, chave OpenAI, sites com login e o dispositivo Android exigem validação operacional com as contas do usuário.
