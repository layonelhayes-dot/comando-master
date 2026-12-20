# KS-O — KSI OMNIA

**Status:** identidade e visão aprovadas em 2026-12-20; implementação futura no roadmap.  
**Posição no roadmap:** 5º componente, substituindo o nome anterior KS-3D sem alterar a ordem oficial.

## 1. Propósito

O KS-O é o estúdio virtual integrado de produção digital da KSI. Seu objetivo é permitir que uma pessoa ou equipe conceba, crie, edite, combine, anime, sonorize e exporte projetos digitais em um ambiente unificado.

O KS-O não deve ser definido por um concorrente específico nem limitado a modelagem 3D. Seu produto central é o fluxo integrado de produção, com dados e ativos compartilhados entre diferentes disciplinas.

## 2. Domínios de criação

- **2D:** desenho, ilustração, pintura, composição e ativos bidimensionais.
- **3D:** geometria, escultura, modelagem, materiais, texturas, objetos e personagens.
- **Geração inteligente:** criação assistida por IA a partir de descrições e imagens de referência.
- **Animação:** rigging, esqueletos, expressões, keyframes, física e sequências.
- **Movimento:** captura, interpretação de poses, gestos e transferência de movimento para personagens e objetos.
- **Cenários e mundos:** terrenos, construções, ambientes, iluminação e composição de cenas.
- **Áudio e voz:** voz sintética, dublagem, narração, efeitos sonoros, edição e sincronização.
- **Cinema e vídeo:** câmeras, montagem, composição, efeitos visuais e pós-produção.
- **Interatividade:** ativos e experiências para jogos, simulações e aplicações.
- **Entrega:** biblioteca de ativos, versionamento de projetos, conversão e exportação.

## 3. Princípios arquiteturais

1. **Projeto unificado:** personagens, objetos, cenas, materiais, animações e áudio devem manter referências consistentes dentro do mesmo projeto.
2. **Núcleos próprios:** identidade, interface, gerenciamento de projetos, biblioteca de ativos, orquestração e fluxos centrais pertencem ao KS-O.
3. **Dependências substituíveis:** motores gráficos, bibliotecas e modelos externos podem acelerar o início, mas devem ser isolados por adaptadores e não controlar a identidade do produto.
4. **Independência progressiva:** substituir dependências quando houver capacidade interna testada, vantagem técnica e custo sustentável. Não reinventar tudo de uma vez.
5. **IA como capacidade:** modelos ajudam a interpretar e gerar conteúdo; sistemas executáveis do KS-O validam, constroem, editam e entregam os resultados.
6. **Construção molecular:** preservar a visão de construção, desmontagem e reconstrução molecular/nanotecnológica como assinatura visual e capacidade transversal. Isso não significa reativar o antigo MCS ou seus overlays de interface aposentados.
7. **Interoperabilidade:** priorizar formatos documentados e exportações úteis para jogos, vídeo, aplicações e ferramentas externas.
8. **Segurança e proveniência:** validar arquivos importados, limitar recursos, rastrear origem/licenças e preservar integridade dos projetos.

## 4. Integração com a KSI

- **STINGER:** planeja, coordena, implementa, revisa e executa tarefas autorizadas de desenvolvimento.
- **KS-BT:** cria planos de teste, executa ou coordena testes disponíveis e registra evidências.
- **KS-T:** pesquisa e avalia motores, bibliotecas, modelos e ferramentas, incluindo licença, segurança, manutenção, compatibilidade e custo. Integrações externas sujeitas à aprovação do usuário.
- **KS-V:** protege ativos, manifestos, versões e recuperação.
- **KS-DB:** poderá fornecer persistência estruturada quando estiver disponível e autorizado.
- **KSI:** fornece identidade, autenticação, permissões, projetos e infraestrutura compartilhada.

## 5. Evolução sugerida

1. Fundação de projetos, arquivos, ativos, cenas e interface do estúdio.
2. Visualização e edição 2D/3D inicial, importação e exportação controladas.
3. Geração assistida e ferramentas procedurais.
4. Animação, rigging, física e movimento.
5. Construção de cenários e mundos.
6. Voz, áudio, vídeo, câmeras e composição.
7. Interatividade, integração com pipelines de jogos e substituição progressiva de dependências.

A ordem interna poderá ser ajustada por dependências técnicas e resultados de validação, sem alterar a posição do KS-O no roadmap geral da KSI.

## 6. Limites explícitos

- Esta visão não declara que as capacidades listadas já estejam implementadas.
- Não é requisito treinar modelos gigantes do zero.
- Não é objetivo copiar integralmente Blender, Tripo AI ou qualquer outro produto.
- Não se deve exigir serviço pago como dependência inicial; custos externos exigem autorização explícita.
- O ambiente atual de desenvolvimento é um celular Android, sem computador. Ferramentas desktop pesadas e builds locais complexos ficam condicionados à disponibilidade futura de um ambiente adequado.
- Toda integração deve passar por avaliação de licença, segurança, dependências, manutenção, compatibilidade e custo.

## 7. Compatibilidade legada

O identificador técnico `ks-3d` pode permanecer temporariamente em contratos internos e branches antigas para evitar quebra de compatibilidade. A interface e a documentação atual devem apresentar o nome **KS-O**. A remoção do identificador legado exige uma migração separada com busca completa de referências e testes de compatibilidade.
