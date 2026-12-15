# Reconciliação das migrações STINGER no Supabase

**Data:** 15/12/2026  
**Projeto:** `comando-master` (`yhesbpspjprmeuehxwyp`)  
**Repositório:** `layonelhayes-dot/comando-master`  
**Branch:** `ksi/master-reconstruction-2026-12-13`  
**Escopo:** alinhamento do histórico de migrações, sem reaplicar SQL.

## Estado remoto confirmado

O projeto Supabase estava ativo e saudável. O histórico remoto contém as três migrações abaixo, aplicadas individualmente e verificadas:

| Versão remota | Migração |
|---|---|
| `20261215183038` | `stinger_approval_bind_head_sha` |
| `20261215183055` | `stinger_durable_worker_primitives` |
| `20261215183108` | `ksi_operational_events` |

A inspeção do schema confirmou a coluna `head_sha`, sua restrição e índice; a coluna `lease_token`; as quatro funções de lease/checkpoint/finalização; a tabela de telemetria, seus índices e restrições; RLS e a política de leitura do proprietário. As quatro funções STINGER são `SECURITY INVOKER`; a função de gravação de telemetria é `SECURITY DEFINER`, com execução concedida somente a `service_role` (sem execução para `anon` ou `authenticated`).

## Reconciliação no repositório

Os três arquivos SQL originais tinham prefixos de versão `20261211...`, ausentes do histórico remoto. Eles foram renomeados para os três prefixos efetivamente registrados pelo Supabase. **O conteúdo SQL foi preservado, sem alterações funcionais.** Os arquivos antigos foram removidos para impedir que um futuro `supabase db push` tente reaplicar versões que o banco não reconhece como executadas.

## Limites desta etapa

- Nenhuma migração foi reaplicada durante a reconciliação.
- Nenhuma tabela ou linha de negócio foi alterada nesta etapa.
- Nenhuma Edge Function foi publicada.
- Nenhum worker foi provisionado ou ativado.
- Nenhum segredo foi lido, alterado ou exibido.
- Nenhum merge foi realizado; a PR #62 permanece draft.

## Verificação concluída

- Os três arquivos com versões remotas existem na branch.
- Os três arquivos antigos foram removidos.
- Os hashes dos blobs dos três arquivos novos são idênticos aos hashes dos arquivos antigos, comprovando que o SQL não foi alterado.
- O histórico remoto continua contendo exatamente uma ocorrência de cada uma das três versões.
- O histórico total retornado pelo Supabase contém 16 migrações; as três versões reconciliadas aparecem uma única vez.
- O schema remoto foi consultado novamente e mantém as colunas, funções, índices, restrições, RLS e política descritos acima.

A execução de `supabase migration list` local/CI e a validação de um `supabase db push --dry-run` não foram realizadas nesta etapa. Não houve push de migrações.
