# KS-V — Encrypted Portable Backup Packages

## Implemented

- Portable versioned backup package using AES-256-GCM authenticated encryption.
- Passphrase-derived encryption key using PBKDF2-SHA-256 with a fixed 310,000-iteration profile.
- Random 128-bit salt and 96-bit nonce for each export.
- Authenticated additional data binds the package to the KSI KS-V v1 format.
- Decryption verifies the authentication tag, parses bounded UTF-8 JSON and revalidates every file against the embedded SHA-256 integrity manifest.
- Wrong passphrases, tampered ciphertext, malformed base64, unsupported algorithms/parameters, unsafe paths and integrity mismatches fail closed.
- Local specialist dispatcher and permission-aware runtime expose `encrypt-backup` and `decrypt-backup` operations.

## Interface KSI — KS-V Vault

- O item **KS-V · Vault** no menu lateral abre o painel de backup do projeto selecionado.
- A interface lista arquivos GitHub elegíveis, permite selecionar até 100 arquivos e lê cada conteúdo a partir da branch consultada.
- Cada blob lido precisa manter o mesmo SHA informado na listagem inicial; se a branch mudar durante a leitura, o backup é abortado.
- Arquivos binários, `.env`, chaves privadas e caminhos de credenciais são excluídos. Conteúdo que acione padrões de segredo do KS-S também bloqueia o arquivo selecionado.
- O painel gera um envelope JSON com o pacote AES-GCM criptografado e metadados de origem (repositório, branch, SHA e data). Os metadados de origem ficam fora do ciphertext; o conteúdo dos arquivos e o manifesto permanecem criptografados.
- A importação do envelope descriptografa e verifica o manifesto e mostra os caminhos. Não grava arquivos nem altera o repositório.

## User responsibilities and limits

- The passphrase is never stored in the package or by KS-V. It must be kept separately; losing it makes the backup unrecoverable.
- The encrypted package is returned to the caller. KS-V does not automatically upload, persist or sync it to cloud storage.
- Decryption returns file contents in memory and does not write or overwrite project files.
- Module limits: up to 1,000 files, 2 MiB per file and 10 MiB total source content. The current UI is intentionally more conservative: up to 100 selected text files, 50 KB per file and 10 MiB total source content. The dispatcher accepts bounded backup package inputs up to 16 MiB.
- Encryption is performed locally through Web Crypto. No network request is made.

## Validation

Automated tests cover export/import round-trip, manifest verification, wrong passphrase, tampered ciphertext, unsupported parameters and runtime dispatch. This feature creates and verifies encrypted backup packages; it does not yet restore files into a Git repository, provide cloud retention, or replace off-device backup retention and disaster-recovery testing.
