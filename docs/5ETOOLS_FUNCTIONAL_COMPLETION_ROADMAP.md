# Roadmap de conclusão funcional V3 — revisão de escopo após a entrega 19

Base técnica: 8822867082360ff0ff937fc660e18933e3f5cdfb, branch feature/5etools-integration, PR #1 draft. As entregas 1–19 são infraestrutura, preservação e evidência, não percentual de funcionalidade. Este plano substitui a sequência 19 → 20 anterior. Decisão do proprietário: resolver integralmente as seis lacunas antes de iniciar testes manuais no aplicativo e retirar definitivamente os importadores V1/V2 ao final. DRM/publicação/distribuição pública e parse PDF continuam fora do escopo. Repositório público por decisão do proprietário; nunca gravar novos payloads upstream, backups, segredos ou resultados detalhados no Git/CI. Não fazer merge na main antes da validação nativa e aprovação separada.

## Diretriz operacional obrigatória — agrupamento e CI (decisão do proprietário, 2026-12-04)

- Agrupar mudanças correlatas em blocos funcionais maiores e commits atômicos, incluindo implementação, testes, regressões e handoff. Evitar um ciclo de CI por microetapa quando as mudanças podem ser verificadas juntas; separar quando houver risco, dependência, investigação de falha ou necessidade de isolamento. Não reduzir escopo, qualidade, denominador, evidência independente, gates ou segurança para acelerar entregas.
- A cada retorno do proprietário, verificar Quality e audit do HEAD. Sempre que qualquer execução relevante da CI ultrapassar 10 minutos de wall time, analisar tempos por job/step/fase, CPU, RSS, variação de runner e redundâncias; implementar otimização quando tecnicamente possível e segura, medir antes/depois em corpus equivalente e registrar no handoff. Se não houver ganho seguro identificável, documentar justificativa e prosseguir. Dez minutos é gatilho de investigação, não timeout artificial nem garantia de duração.
- Fast/Quality em blocos intermediários; corpus real nos marcos de risco/tema e full audit no gate, todos obrigatórios quando aplicáveis. Não mascarar falhas, dispensar checks necessários, trocar o corpus por amostras nem persistir payload upstream em caches/artifacts públicos. Uma falha requer correção e validação antes de avançar. Handoff pequeno registra agrupamento, métricas/decisão de otimização e próximo bloco.

### Diretiva de validação por ciclos — decisão do proprietário, 2026-12-08

- Quality integral e Structural Audit fast em cada commit intermediário; não incluir marker de corpus por padrão. Agrupar até três commits intermediários independentes, com handoff e checks verdes; fechar ciclo com auditoria de corpus no HEAD ([functional-corpus-audit]), mantendo coorte comparável. Não iniciar ciclo novo com checkpoint pendente. Antecipar o checkpoint em alteração de pins/coorte, identidade, schema, autorização, integridade, staging/readback, ou decisão dependente de evidência real. No fechamento de fase/cutover exigir também full audit e reprodução aplicáveis no candidato final; nenhum gate é dispensado.
- Registrar no handoff último SHA/run de corpus aprovado, posição no ciclo, tempos reais, próxima auditoria e deltas esperados; qualquer falha bloqueia avanço. Política detalhada: [5ETOOLS_FUNCTIONAL_CI_CYCLE_POLICY.md](5ETOOLS_FUNCTIONAL_CI_CYCLE_POLICY.md). Não confundir fast verde com cobertura real. Não há enforcement por proteção de branch observado; não promover PR/merge/ativação sem gate obrigatório aprovado.
- Evidência inicial: 19A.14o audit push 48150822586 ~20m54s wall (corpus 18m12s); 19A.14p audit fast 48155851926 ~1m14s, Quality 48155868204 ~3m42s, ambos verdes. Corpus explicitamente skipped, não ganho algorítmico equivalente; redução de espera no ciclo intermediário. Manter investigação quando CI >10min e otimizar apenas sem reduzir cobertura.

## Requisito obrigatório de disponibilidade inicial (correção do proprietário)

Ao iniciar o aplicativo candidato pela primeira vez, todo o conteúdo Main e Homebrew do corpus acordado deve estar instalado, indexado, disponível para consulta e utilização nos consumidores do runtime, sem importação manual, seleção de arquivo, download upstream, login, etapa de configuração ou validação pelo usuário. A geração/empacotamento do catálogo inicial ocorre antes do build/execução, no ambiente privado local, a partir dos snapshots fixados; incluir o conteúdo no build local ou recurso privado de bootstrap provisionado automaticamente, nunca adicionar os payloads ao repositório público. Instalação inicial offline, bootstrap idempotente e startup subsequente com fontes, filtros, alterações manuais e personagens preservados. Não confundir conteúdo disponível com seleção automática de toda opção em personagem: as escolhas de edição/fonte e filtros existentes permanecem funcionais e visíveis, sem exigir importação inicial. Importador V3 permanece para atualizações incrementais e conteúdo adicional futuro. Falha de bootstrap deve ser explícita, nunca abrir catálogo incompleto como pronto.

Critérios adicionais vinculantes: 19A gera o catálogo inicial completo; 19B implementa bootstrap automático real e persistência, 19C/D exercitam consumidores com dados inicializados automaticamente; 19E/F verificam instalação limpa offline, upgrade, restart, interrupção, recuperação e ausência de duplicação. 20A valida build local com catálogo provisionado e 20B comprova o mesmo funcionamento após retirada V1/V2. No emulador, abrir o app e usar o conteúdo imediatamente após carregamento automático: importação manual não é pré-requisito. Nenhum gate pode ser concluído com conteúdo inicial faltante.

## Definição do alvo e denominador

Conteúdo do Main 5e.tools e Homebrew selecionado/aprovado, incluindo todos os livros e funcionalidades já integrados, todos os 13 kinds do contrato canônico e seus registros e relações necessários. Não limitar implicitamente ao piloto, aos exemplos sintéticos, aos livros PHB/MM ou à conversão bem-sucedida. Registrar catálogo de fontes, edição, versões, variantes, registros elegíveis e ocorrências brutas, incluindo ausências e bloqueios. Para Homebrew, decisão explícita por fonte, namespace independente e resolução de dependências; material sem autorização de uso não é ativado. O universo completo upstream não é presumido equivalente ao catálogo desejado; nenhuma exclusão de livro, família mecânica ou registro pretendido pode ser decidida silenciosamente. Na primeira entrega apresentar inventário de diferenças para aprovação do escopo pelo proprietário; enquanto houver lacunas do corpus acordado, fase não termina. Cobrir também registros de consulta não mecânicos no escopo (texto, tabelas e informações relevantes), distinguir campos consultáveis de efeitos computáveis e testar ambos. Quando a regra exigir escolha/adjudicação do mestre, representar a decisão explícita e seu efeito no estado/consumidores; mero texto, status needsReview, fallback silencioso ou implementação fictícia não vale como suporte mecânico. Corrigir conversão, semântica, referências ou consumidor até funcionar. Sem metas artificiais de número de commits ou prazos. As subentregas abaixo são unidades iniciais, expansíveis se necessário.

## 19A — Pipeline consolidado Main + Homebrew (lacunas pipeline e Homebrew)
- A1: inventário operacional, fixar commits Main/Brew e versão do conversor/contrato, política de fontes e edição, manifesto de escopo acordado; denominar registros elegíveis, invalidIdentity, outsidePilot, bloqueios, 1:N e N:1, fontes adicionais, registros aninhados e lacunas de cobertura. Comparar baseline real e não só identidade nominal.
- A2: CLI local reproduzível, seleção de fonte/livro, conversão de todos os 13 kinds e registros consultáveis acordados, resolução de copies/templates/variants/tags/IDs, validação estrutural/semântica, emissão determinística em packs e manifesto com hashes, dependências e relatório local. Sem export de conteúdo em CI, sem executar código upstream. Suportar múltiplos packs por fonte e dependências entre packs.
- A3: conversão Homebrew não amostrada para fontes aprovadas, separar origens e precedência, dependências Main/Brew qualificadas, consentimento local e origem verificável; nenhuma ativação de fonte não selecionada. Comparar saída real com denominador completo do corpus, corrigir todos os gaps acordados (não contar apenas os emitidos). Pipeline de instalação local documentado para Windows.
Gate: todos os registros acordados contabilizados e convertidos/representados sem perda de informação necessária; zero registros desejados sem tratamento, zero IDs duplicados indevidos, dependências obrigatórias sem resolução ou exclusões não aprovadas; reprodução de mesmos bytes/hashes com mesmos inputs/configuração, teste real Main + fontes Homebrew aprovadas, auditoria completa. Conteúdo fica local.

## 19B — Importador V3 e persistência incremental (lacuna integração efetiva)
- B1: modelo de persistência canônico V3, preservar proveniência, edição, raw/normalized, ID físico estável, revisão/mapeamento manual, fontes compartilhadas e múltiplos packs; adaptar schemas comuns para não depender do importador V2. Transição de snapshots existentes sem sobrescrever alterações locais. Repositórios SQLite/IndexedDB/fallback atual, constraints/índices e migrações idempotentes.
- B2: parser/preview/import V3 real no store e tela de arquivo, seleção/enable/disable local e catálogo; planos de insert/update/noop/conflict explícitos, fontes reutilizáveis quando mesma identidade, upsert por ID e hash, import incremental e update apenas com decisão de conflito; lote multi-pack e dependências. Rejeitar versões incorretas, entradas não aprovadas, colisão divergente, stale plan; preservar conteúdo e mapeamentos. Sem importar pelo V1/V2 nem converter silenciosamente para V2.
- B3: bootstrap e leitor runtime consomem canonical V3 ou projeção runtime explicitamente versionada e lossless para contratos suportados; build do catálogo candidato com fontes selecionadas, persistência de catálogo e configuração, atualização coerente dos índices, busca e consulta. Usar infraestrutura já existente, sem duplicar store ou manter candidato sem consumidores. Workflows privados/local-only: integridade, origem, trust para pacotes externos; autorização de instalação local separada de DRM/distribuição, não desbloquear rotas de publicação.
Gate: real roundtrip V3, instalação e consulta no runtime por APIs do app, reload, replay no-op, pacote de mesma fonte, atualizações incrementais, edição distinta e Homebrew, preservação de V1/V2 instalados/IDs/dados e seleção explícita; sem dependência de importadores antigos para nova ingestão.

## 19C — Paridade mecânica e consumidores de produção (lacuna mecânica)
- C1: matrix por kind × ocorrência × campo × consumidor, confrontar histórico/manual e conteúdo real convertido. Determinar comportamento esperado por edição, criar regressões diferenciais (baseline vs V3 quando equivalentes), casos dourados de regras quando novos, e testar leitura real, não apenas projeção de campo. Corrigir normalização e motor.
- C2: classes/subclasses/features, espécies/backgrounds, feats, pré-requisitos, ASI, proficiências, multiclass, progressão, choices e recursos, descanso, spellcasting e pact slots; criação e level-up com fontes/edições variadas, reversão/reconciliação.
- C3: magias e acesso, custo/slots, concentração, duração, escalonamento, dano/efeitos, saves, resistências, condições, combate, criaturas e ações/multiattack, armas/armaduras/equipamentos, magic items, attunement, charges, ações e recursos; ciclo de turno/descanso e decisões manuais explícitas quando regra exigir. Corrigir discrepâncias mecânicas atuais; validar consulta, representação e efeitos. Casos integrados Main e Homebrew e 2014/2024.
Gate: 13 kinds e todos os campos/efeitos operacionais do corpus acordado com consumidores reais exercitados; zero comportamento conhecido divergente sem correção, zero placeholders mecânicos no escopo, nenhuma regressão do legado; resultados das fórmulas, estados, escolhas, recursos e efeitos comparados com oracle independente ou baseline validado. A contagem de schemas válidos e os três testes sintéticos anteriores não satisfazem este gate. Teste parametrizado quando houver equivalência de classes de comportamento, mais casos por ocorrência para exceções.

## 19D — Relações funcionais e preservação de identidade (lacuna relacionamentos)
- D1: resolver grafo multi-pack com identidade qualificada, relações obrigatórias, aliases, categorias, precedência/reprints, provider e selectors; implementar vínculo Main/Brew, regras de edição explícitas, colisões e ambiguidades com decisões registradas, sem fallback por nome. Preservar vínculos históricos/runtime-only, remover somente redundâncias provadas e autorizadas.
- D2: grants, escolhas, dependências de progressão e recursos, spell lists/acesso, equipamento inicial, configuração/filtros, referências diretas/aliases, personagens, encontros, builds e histórico; migração de referências por ID com mapping 1:1/1:N autorizado, sem perda de estados manuais ou identidade. Implementar comportamento de desabilitar fonte, alterar filtro, revogar escolha, reconciliar e reativar com efeitos consistentes.
- D3: testes funcionais de fechamento do grafo no runtime e transições de seleção; validar todos os endpoints e vínculos do corpus, inclusive relações cíclicas onde permitidas e ciclos proibidos; validar snapshots e seletores pós-migração, ausência de referências órfãs e comportamento de providers. C/D podem alternar commits; gate conjunto para dependências cruzadas.
Gate: 100% das relações obrigatórias do corpus resolvidas com semântica e destino corretos; nenhuma referência antiga perdida, ambígua sem decisão, grant duplicado, seleção impossível ou efeito omitido. Consulta de dependências/aliases e testes reais de criação, progressão e combate com fontes diferentes.

## 19E — Checkpoint, armazenamento e rollback reais (lacuna persistência e recuperação)
- E1: integrar captura ao aplicativo, AsyncStorage key enumeration, SQLite real e IndexedDB real, armazenamento privado Expo/arquivo/web apropriado, bytes runtime/compêndio, todos os stores, drafts, recovery, quarantine, configs, cache/index e referências. Verificar escopo/ausências e integridade; export e restore lógicos completos; backup nativo/physical DB ou equivalente restaurável com prova de cobertura, sem apagar dados desconhecidos. Não usar POSIX Node como solução mobile.
- E2: transação real de instalação/cutover em perfil descartável com os mesmos adaptadores e serviços de produção: staging, lock por instalação, CAS/version guard, journal durável, commit/publicação única de estado coerente ou protocolo de recuperação que impeça visibilidade parcial, hidratação/restart, rollback integral do estado anterior e verificação. Reaproveitar APIs de backup/catalog update/portable restore. Quarentena preservada para evidência mas não substitui restauração. Sem depender de estado em memória ou só da comparação de snapshots.
- E3: matrizes de injeção de falha antes/depois de cada write, flush, publicação e recovery, falhas SQLite/IndexedDB/AsyncStorage/arquivo, interrupção, duplicidade, concorrência, corrupção, disco/quota e falta de espaço; testes de restauração/upgrade de fixtures V1/V2 (dados existentes), export/readback, referências, estados desconhecidos, dados manuais e recuperação. Captura e rollback sem reproduzir segredos nos logs; medição de limites/memória e comportamento de arquivo privado.
Gate: testes automatizados com SQLite/IndexedDB reais descartáveis e contratos dos adaptadores Expo; estado ativo coerente antes/depois, rollback completo comprovado comparando dados e efeitos, restart e reexecução idempotentes, concorrência e falhas rejeitadas/recuperadas. Implementação nativa incluída; a verificação de dispositivo real continua a etapa de teste posterior, não motivo para postergar código.

## 19F — Hardening e regressão funcional integrada (fecha as seis lacunas)
- F1: evitar hashing/serialização/revalidação redundante, escrita em lotes, parsing e IO limitados, índices e cache invalidados, cancelamento/retomada, bloqueio de operações concorrentes e prevenção de UI congelada, limites de recursos ajustados por benchmark real. Estabelecer baseline e budgets mensuráveis antes de otimizar; reportar tempos, pico de memória, tamanho, cold/warm start e volume de imports; não esconder falhas com skips/timeouts arbitrários.
- F2: jornada automatizada real Main + Homebrew, install → consulta → criação → progressão → equipamento/magias/recursos → combate → salvar → reload → atualizar pacote → rollback → restaurar; comparar estado e resultados de mecânicas/refs com fixtures independentes. Testar instalação limpa e upgrade de instalação legado representativa, múltiplos packs, edição, filtros e dados manuais. Incluir testes de todas as famílias e casos excepcionais no denominador pactuado.
- F3: matriz final funcional de gates com evidência por corpus/commit/manifest, audit de source refs, CI fixado no mesmo snapshot e build, fast em iterações e full em marcos. Testar no ambiente descartável com APIs reais, não somente inspeção de candidatos. Separar autorização de teste local/ativação do candidato de release pública/DRM e aceitação nativa; manter gates de produção bloqueados até prova. Nenhuma lacuna crítica/alta pendente do corpus; qualquer gap reabre fase correspondente, não vira disclaimer.
Gate: Quality, full upstream audit e suite funcional integrada aprovadas para o mesmo commit; nenhuma funcionalidade desejada implementada só como preview, nenhuma perda ou referência órfã, sem erro conhecido de conversão/mecânica/persistência, budgets cumpridos. Gerar checklist rastreável para testes manuais e registrar limites do que apenas o dispositivo poderá provar.

## 20A — Cutover funcional no candidato isolado
Com gates anteriores satisfeitos, gerar catálogo candidato local reproduzível Main + Homebrew, aplicar V3 como caminho padrão do candidato via adaptadores reais, executar upgrade, validar bootstrap, todos os consumidores e persistência, testar rollback antes da retirada dos importadores. Testar instalação limpa e atualização com dados representativos. Não ativar conteúdo em instalação real do proprietário nem publicar. Manifesto vinculando SHA aplicação, upstream e catálogo/configuração, pacote de teste privado local e roteiro Windows/Android; sem payload upstream commitado.
Gate: candidato no branch usa conteúdo V3 efetivamente e é autossuficiente; toda jornada funcional automatizada verde.

## 20B — Retirada definitiva dos importadores V1/V2 (última entrega de implementação)
Autorizada pelo proprietário para o candidato; somente após 19A–F e 20A aprovados. Remover rotas/telas, actions/store API, import paths públicos V1/V2 e fallback unversioned, exportadores/templates de ingestão antigos, bootstraps/fixtures de runtime legados substituíveis, dependências e gates de CI obsoletos após cobertura equivalente V3. Auditar referências/transitive imports: nenhum caminho de importação ativa V1/V2, nem V3 disfarçado de V2. Não remover contratos mecânicos compartilhados, regras 2014, dados do catálogo existente nem leitores necessários a backups/snapshots. Separar a migração one-way V1/V2 → V3 e compatibilidade de recuperação do importador: migrador de dados antigos isolado (não oferece importar V1/V2 como novo conteúdo), backup e restauração versionados e fixtures de regressão antigas mantidas somente nesse limite. Se não houver mais qualquer necessidade de código antigo, remover após prova; nunca apagar fonte de dados para tornar teste verde. Provar ausência de caminhos legados por teste de API/UI e análise estática; validar que a migração preserva IDs e dados mesmo após retirada, V3 é única ingestão e não há downgrade/reimport. Reexecutar full audit e Quality no HEAD, toda suíte funcional e checks de build.
Gate: único importador canônico V3 funcional, no legado ativo, todos os gates técnicos 19A–F satisfeitos também após retirada, manifesto final e checklist de testes. A alteração é reversível pelo Git no branch; nenhuma remoção irreversível de dados do usuário, merge na main ou promoção antes dos testes nativos e aprovação explícita. Backups antigos continuam restauráveis por migrador, não por importador antigo.

## Início de testes manuais (após 20B)
Usar checkout feature/5etools-integration no Windows, perfil/snapshot de emulador separado, dados locais de teste e catálogo candidato gerado pelo CLI e provisionado automaticamente no bootstrap, nunca única cópia de personagem real. Testar disponibilidade inicial offline sem importação manual e funcionamento real com Main/Brew, 2014/2024, instalação incremental, consulta, criação, level-up, feats/choices, magias, equipamentos, criaturas, combate/condições, salvar/reabrir, atualização/rollback, migração de backup antigo, falhas/restart, acessibilidade, performance. Automatizar Maestro quando viável; Android primeiro, iOS/web conforme plataformas do aplicativo e escopo de validação. Registrar commit, build, catálogo, ambiente, resultado e evidência sem dados privados. Falha funcional reabre fase pertinente; consertar antes de promover. Não afirmar dispositivo verificado antes de executar. Merge/uso real e eventual descarte de artefatos de migração exigem aceitação pós-teste. DRM/publicação seguem adiados.

## Operação e handoff

- Ordem inicial: 19A1 → A2 → A3 → B1 → B2 → B3 → C/D (intercalados se necessário) → E1–E3 → F1–F3 → 20A → 20B. Dividir qualquer entrega que não puder ser concluída com segurança; não impor teto. Cada commit deve trazer código funcional, testes e handoff objetivo com critérios cumpridos, gaps, próximo passo e SHA. Não substituir implementação por novos relatórios.
- Verificar Quality e structural de cada entrega antes de continuar; full audit nos marcos e quando alteração estrutural exigir. Fixar snapshots em 19A, validar candidato final no mesmo commit. Não cancelar auditoria em execução para publicar documentação.
- Próximo passo: confirmar auditoria completa da entrega 19, então iniciar 19A1; inventário do corpus real e manifesto de escopo, política de seleção de fontes Homebrew; decisões de corpus que exigirem proprietário explicitadas. Nenhum trabalho funcional implementado neste documento. 

## Handoff 19A.1

Ver [5ETOOLS_FUNCTIONAL_CORPUS_INVENTORY.md](5ETOOLS_FUNCTIONAL_CORPUS_INVENTORY.md). O lock usa a dupla de commits validada na entrega 19. Seleção do corpus e disposição de registros não resolvidos ainda precisam de fechamento; não considerar A1 concluída apenas pelo inventário preliminar.

## Atualização incremental de conteúdo (extensão do roadmap)
- 19A.4: detectar alterações de snapshots Main/Brew por commit, blob, fonte e identidade; invalidar dependentes e reprocessar alterações transitivas, sem assumir que apenas arquivos modificados importam. Comparar inventários e produzir plano determinístico add/update/deprecate/noop/conflict. Fixar snapshot novo somente após validação.
- 19A.5: gerar pacote privado V3 inicial ou incremental com mesma cadeia de conversão, versões, hashes, sequência, base obrigatória, dependências e assinatura existente; recusar base incorreta, fornecer fallback de catálogo completo quando necessário. Nenhum payload upstream no Git/CI.
- 19B.4: atualizador no app, consultar manifesto privado, preview de alterações/impacto em personagens, download opcional ou arquivo local, validação, checkpoint, aplicação transacional, rollback e proteção anti-replay; preservar catálogo offline. Fonte Homebrew nova requer seleção; não habilitar publicação pública.
- 19F.4: regressão integrada de atualização Main/Brew, erratas, dependentes transitivos, exclusões sem quebrar referências, fontes novas, base stale, assinatura inválida, interrupções, restart e rollback. Build inicial completo continua obrigatório sem importação/download pelo usuário.
A1/A2/A3 antes de A4/A5; B4 após B1–B3; F4 após E e F1–F3. Reutilizar catalogTrust, catalogUpdateTransaction, catalogPackageRepository e download coordinator. Atualização de conteúdo não pressupõe atualização de código; mecânica não suportada exige correção antes de ativar o lote afetado. Conversão no computador local; endpoint privado opcional, não serviço público obrigatório.

## Política de CI revisada

Cada fase 19A–F é um tema, sem limite de commits; Quality + fast por commit, full somente na conclusão do tema, correção de full falho ou candidato final (exceção se risco concreto fora do fast). A1c implementa fronteira de leitura operacional dos insumos selecionados; pendências de disposição/seleção continuam abertas e devem ser tratadas no pipeline A2/A3, sem declarar A1 funcionalmente fechado antes de reconciliar o corpus.

## Handoff 19A.2a

Ver [5ETOOLS_FUNCTIONAL_CONVERSION_CLI.md](5ETOOLS_FUNCTIONAL_CONVERSION_CLI.md). Primeiro CLI de geração real de packs V3 privados, seleção exata, validação conjunta e disposição por ocorrência. Escopo dos conversores ainda piloto; Homebrew e consulta ainda não convertidos por este CLI. Próximo passo é expansão funcional dos conversores e preparação das coleções, não novo relatório de aceitação.

## Handoff 19A.2b

Ver [5ETOOLS_FUNCTIONAL_INDEXED_CONVERSION.md](5ETOOLS_FUNCTIONAL_INDEXED_CONVERSION.md). Magias/criaturas Main selecionadas além dos pilotos, edição sem inferência temporal, observações de classe qualificadas e bloqueios por ocorrência. Pilotos históricos preservados para comparar; cobertura real expandida ainda não aferida. Próximo 19A.2c equipamentos/magic items.

## Handoff 19A.2c

Ver [5ETOOLS_FUNCTIONAL_ITEM_CONVERSION.md](5ETOOLS_FUNCTIONAL_ITEM_CONVERSION.md). CLI usa conversão expandida de itens por coordenada, variantes com edição explícita e diagnóstico por base. Não fechar cobertura até tratar as lacunas de transformações/identidade/coleções; próxima 19A.2d classes e features, seguida de origens/feats/conditions e coleções auxiliares.

## Handoff 19A.2d

Ver [5ETOOLS_FUNCTIONAL_CLASS_CONVERSION.md](5ETOOLS_FUNCTIONAL_CLASS_CONVERSION.md). Classes/subclasses/features Main além dos pilotos; fonte/edição explícitas e seleção fechada de dependências; progressão e tabelas suportadas preservadas. Próximo 19A.2e: origens, feats, optional features e conditions; depois consulta/suporte, resolução real das lacunas, Brew e updates.

## Handoff 19A.2e

Ver [5ETOOLS_FUNCTIONAL_ORIGIN_FEATURE_CONVERSION.md](5ETOOLS_FUNCTIONAL_ORIGIN_FEATURE_CONVERSION.md). Expansão selecionada de espécies/subespécies/backgrounds, feats/optional features/conditions. As oito etapas de conversão Main têm caminho expandido; não significa cobertura integral. Próximo 19A.2f: consulta e coleções auxiliares (incluindo status/disease sem relabel), resolução de lacunas e regressão real antes de fechar 19A; A3 Brew e A4/A5 updates ainda pendentes.

## Handoff 19A.2f

Ver [5ETOOLS_FUNCTIONAL_REFERENCE_PACKS.md](5ETOOLS_FUNCTIONAL_REFERENCE_PACKS.md). Contrato local de referência, consulta offline e suporte de definições, sem relabel de entidades nem declaração de efeito funcional; ledger explícito e bytes verificáveis. Próximo 19A.2g: resolver lacunas estruturais de copies/templates/variants e preparar regressão expandida real. A3/A4/A5 pendentes; integração do leitor de referências ao app em B/C, conforme natureza dos registros.

## Handoff 19A.2g.1

Ver [5ETOOLS_FUNCTIONAL_STRUCTURAL_EXPANSION.md](5ETOOLS_FUNCTIONAL_STRUCTURAL_EXPANSION.md). Reuso de preview de template/versão em conversão Main spell/monster, sem mudar piloto histórico. Próximo 19A.2g.2: ampliar transformações e famílias, com regressões da fonte fixada; depois execução real expandida e fechamento de lacunas, A3/A4/A5.

## Handoff 19A.2g.2

Ver [5ETOOLS_FUNCTIONAL_STRUCTURAL_EXPANSION_2.md](5ETOOLS_FUNCTIONAL_STRUCTURAL_EXPANSION_2.md). Resolver expandido em todas as famílias, versões simples de feat/optional feature, operações adicionais; variantes complexas e outras famílias ainda requerem emissão e fechamento. Próxima 19A.2g.3: fonte aninhada e vínculos cross-owner, preparar execução real expandida; A3/A4/A5 pendentes.

## Handoff 19A.2g.3

Ver [5ETOOLS_FUNCTIONAL_CROSS_SOURCE_LINEAGE.md](5ETOOLS_FUNCTIONAL_CROSS_SOURCE_LINEAGE.md). Versões spell/monster/feat/optionalfeature de outra fonte selecionada com proveniência-pai e destino verificado; vínculos cross-owner herdados mantidos como referências pendentes de consumidor. Próxima 19A.2h: execução real expandida e reconciliação de gaps, com testes locais/CI agregados e full somente no fechamento 19A. A3/A4/A5 pendentes.

## Handoff 19A.2h.1

Ver [5ETOOLS_FUNCTIONAL_CORPUS_REHEARSAL.md](5ETOOLS_FUNCTIONAL_CORPUS_REHEARSAL.md). Primeira execução expandida direcionada no CI; analisar logs agregados e corrigir bloqueios observados antes de avançar A3. Full no fechamento 19A.

## Handoff 19A.2h.2

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_1.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_1.md). Primeiro ensaio real verde, priorização de 135 magias sem class direta e wrappers de publicação. Próxima 19A.2h.3: analisar delta, edições e classificação de fontes, variantes de itens e restantes blockers reais; A3 Brew, A4/A5 updates pendentes.

## Handoff 19A.2h.3

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_2.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_2.md). Revisão de edição/classificação Main e variantes com aritmética literal/merge flat. Próxima 19A.2h.4: medir delta, corrigir resolver dinâmico e referências cross-owner, espécies e demais lacunas; A3/A4/A5 pendentes.

## Handoff 19A.2h.4a

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_3.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_3.md). Resolver de variáveis de criaturas e operações de proficiência/tamanho; próximo 19A.2h.4b: avaliar delta real e tratar cross-owner, espécies e restantes variantes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4b.1

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_4.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_4.md). Expansão de versões de race/subrace e verificação de identidade/owner. Próximo 19A.2h.4b.2: medir delta e tratar grafo cross-owner; demais gaps, Brew e updates pendentes.


## Handoff 19A.2h.4b.2

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_5.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_5.md). Grafo de reskins e referências qualificadas entre subclasses; próximo 19A.2h.4c: medir delta e tratar versões, operações e identidades remanescentes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4c.1

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_6.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_6.md). Suporte a referenceSources string em versões funcionais; próximo 19A.2h.4c.2: medir delta e corrigir ordem merge/expansão e identidade das subraças. Grafo restante, A3/A4/A5 pendentes.


## Handoff 19A.2h.4c.2

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_7.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_7.md). Versões de subraças nomeadas após merge, com identidade e proveniência verificadas. Próxima 19A.2h.4c.3: medir delta e tratar subraças sem nome e lacunas restantes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4c.3

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_8.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_8.md). Identidade funcional de subraças sem nome e suas versões. Próxima 19A.2h.4d: medir delta e tratar bloqueios de texto/grafo e demais transformações. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.1

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_9.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_9.md). Transformação restrita de filtros em rótulos de tabelas de classes. Próxima 19A.2h.4d.2: medir recuperação do grafo e tratar operações restantes do corpus. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.2

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_10.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_10.md). Modificadores de sentidos e listas de magias de criaturas. Grafo de classes sem bloqueios no ensaio anterior. Próxima 19A.2h.4d.3: medir delta e tratar operações remanescentes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.3

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_11.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_11.md). Walker literal aninhado de criaturas; próximo 19A.2h.4d.4: medir delta e tratar padrões textuais e operações restantes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.4

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_12.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_12.md). Gramáticas finitas de substituição textual para criaturas. Próxima 19A.2h.4d.5: medir delta e tratar operações estruturais remanescentes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.5

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_13.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_13.md). Escala de XP e mapas opcionais de bônus de criaturas. Próxima 19A.2h.4d.6: medir delta, diagnóstico agregado seguro e operações remanescentes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.6

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_14.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_14.md). Diagnósticos agregados seguros de modificadores. Próxima 19A.2h.4d.7: corrigir grupo dominante identificado no CI. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.7

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_15.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_15.md). Renomeação exata de entradas de criaturas. Próxima 19A.2h.4d.8: medir delta e tratar formatos de modificadores de magias. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.8

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_16.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_16.md). Formatos adicionais de listas de magias de criaturas; renameArr eliminou 54 bloqueios no ensaio anterior. Próxima 19A.2h.4d.9: medir delta e tratar templates e projeções de criaturas. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.9

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_17.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_17.md). Herança restrita de templates de criaturas. Próxima 19A.2h.4d.10: medir delta, pré-requisitos e projeções pendentes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.10

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_18.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_18.md). Gate conservador de pré-requisitos de template; herança eliminou 14 bloqueios no ensaio anterior. Próxima 19A.2h.4d.11: medir delta e resolver projeções pendentes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.11

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_19.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_19.md). Projeção de escolhas de tipo e atributos dinâmicos, sem valores mecânicos inventados. Próxima 19A.2h.4d.12: medir delta e classificar formas excepcionais restantes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.12

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_20.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_20.md). Diagnóstico seguro de AC/size e famílias de padrões textuais; 415/418 versões emitidas no ensaio anterior. Próxima 19A.2h.4d.13: resolver formatos comprovados e avançar para itens. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.13

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_21.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_21.md). AC não declarado e tamanho escalar reconhecido como projeção de consulta. Próxima 19A.2h.4d.14: medir delta e avaliar últimas transformações textuais. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.14

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_22.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_22.md). Captura integral restrita de frase de ação; 418/418 versões emitidas no ensaio anterior. Próxima 19A.2h.4d.15: medir delta, HP e últimos padrões textuais. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.15

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_23.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_23.md). HP ausente representado explicitamente para consulta em review; próximo 19A.2h.4d.16: medir delta, investigar texto restante e avançar lacunas de itens/origens. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.16

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_24.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_24.md). Variante mundana de armadura para montaria com aritmética explícita e projeção como equipamento, sem AC vestível. Próxima 19A.2h.4d.17: medir delta conjunto HP/itens e tratar seletores restantes com evidência. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.17

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_25.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_25.md). Seletor de prefixo literal para entradas de itens concretos; diagnóstico agregado de speed e modificadores de itens. Próxima 19A.2h.4d.18: medir delta, investigar speed e textos via blob Git, tratar transformações/classificação de itens com evidência. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.17a

Ver atualização em [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_25.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_25.md). Correção da classificação declarada da fixture rejeitada; ensaio real anterior recuperou 15 itens, sem falhas de staging, mas CI de testes falhou. Próxima 19A.2h.4d.18 somente após Quality/fast verdes.


## Handoff 19A.2h.4d.18

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_26.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_26.md). Ausência de movimento preservada como mapa vazio com revisão explícita. Próxima 19A.2h.4d.19: medir delta e investigar padrões de texto restantes via blobs Git. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.19

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_27.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_27.md). replaceTxt de item com props null/caption e diagnóstico de atributos. Próxima 19A.2h.4d.20: medir delta e investigar atributos ausentes e wildcard restantes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.20

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_28.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_28.md). Atributos ausentes preservados sem array parcial nem defaults. Próxima 19A.2h.4d.21: medir delta, investigar wildcard restantes e lacunas de itens. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.21

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_29.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_29.md). Wildcard funcional com seleção exclusiva de nomes de entradas. Próxima 19A.2h.4d.22: medir delta e investigar quatro padrões regex restantes e lacunas de itens. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.22

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_30.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_30.md). Fronteira inicial literal de palavra para quatro reskins PSZ. Próxima 19A.2h.4d.23: medir delta e avançar nas lacunas restantes de itens/origem. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.22a

Ver correção em [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_30.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_30.md). Erro de sintaxe na edição de resolver.js corrigido, ensaio direcionado repetido no novo CI. Próxima 19A.2h.4d.23 após checks verdes.


## Handoff 19A.2h.4d.22b

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_30.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_30.md). Reconstrução integral de resolver.js a partir do último commit verde, diff reversível e validação Node isolada da função. Repetir ensaio direcionado; próxima 19A.2h.4d.23 após checks verdes.


## Handoff 19A.2h.4d.23

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_31.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_31.md). Conversão de venenos mundanos sem UID de tipo com evidência explícita. Próxima 19A.2h.4d.24: medir delta e tratar equipamento sem dano/AC, referências e classificação. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.24

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_32.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_32.md). Referência de maestria anotada em arma mundana preservada para revisão. Próxima 19A.2h.4d.25: medir delta e avaliar representação V3 de arma sem dano e armadura com AC herdada. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.25

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_33.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_33.md). AC, requisito de força e stealth com evidência de base qualificada para armadura mundana; próxima 19A.2h.4d.26: medir delta e tratar arma não danosa sem fabricar fórmula. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.26

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_34.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_34.md). Arma não danosa V3 review-only, sem projeção V2 fictícia. Próxima 19A.2h.4d.27: medir delta e classificar itens/variantes restantes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.26a

Ver atualização em [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_34.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_34.md). Corrige tipagem Iterable de referências externas; ensaio anterior recuperou Net, Quality falhou no typecheck. Próxima 19A.2h.4d.27 após CI verde.


## Handoff 19A.2h.4d.27

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_35.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_35.md). Raridade unknown em bases tipadas reconhecida como mundana por evidência upstream; variantes elegíveis e barding preservam proveniência. Próxima 19A.2h.4d.28: medir delta, transforms e classificação/identidade restantes. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.28

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_36.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_36.md). Variantes de tratamento de armas com custo-base ausente retêm expressão sem preço fictício. Próxima 19A.2h.4d.29: medir delta, identidade de origem e classificação existente. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.29

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_37.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_37.md). Owner ausente em subraça derivado de copy qualificado, sem alterar raw ou identidade histórica. Próxima 19A.2h.4d.30: medir delta e reconciliar classificações/pendências Main. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.30

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_38.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_38.md). Conversões integralmente bloqueadas zeradas; proposta tipada de reconciliação de kind para raridade unknown preserva IDs e detecta colisões, sem migração. Próxima 19A.2h.4d.31: consolidar disposição de pendências Main. A3/A4/A5 pendentes.


## Handoff 19A.2h.4d.31

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_39.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_39.md). Evidência auxiliar selecionada preservada privadamente e pendências encaminhadas por responsável, sem ativação nem fechamento artificial. Próxima 19A.2h.4d.32: decompor auxiliares e preparar A3. A4/A5 pendentes.


## Handoff 19A.2h.4d.31a

Ver correção em [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_39.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_39.md). Mapeamento exaustivo de usage no ledger mantém auxiliar distinto de referência mecânica; sem mudança de escopo. Próxima 19A.2h.4d.32 após CI verde.


## Handoff 19A.2h.4d.32

Ver [5ETOOLS_FUNCTIONAL_CORPUS_GAPS_40.md](5ETOOLS_FUNCTIONAL_CORPUS_GAPS_40.md). Coleções auxiliares verificadas recebem uso de consulta/referência mecânica; demais recebem categoria fechada e agregado privado-seguro. Próxima: medir delta e iniciar 19A.3, mantendo backlog Main explícito e sem fechar gate 19A. A4/A5 pendentes.


## Handoff 19A.3a

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_REVIEW.md](5ETOOLS_FUNCTIONAL_HOMEBREW_REVIEW.md). Aprovação Homebrew vinculada a seleção e snapshot; referências privadas aprovadas, entidades canônicas pendentes. Próxima 19A.3b: conversores canônicos e dependências qualificadas. Backlog Main preservado, gate 19A aberto.


## Handoff 19A.3b

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_CONVERSION.md](5ETOOLS_FUNCTIONAL_HOMEBREW_CONVERSION.md). Conversão canônica não amostrada de subset autônomo spell/feat/equipment; staging conjunto, aprovação por fonte, ensaio descartável de fonte completa. Próxima 19A.3c: ampliar dependências e famílias. Gate 19A aberto.


## Handoff 19A.3c.1

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_FEATURES.md](5ETOOLS_FUNCTIONAL_HOMEBREW_FEATURES.md). Talentos/optional features com pré-requisitos e grants em revisão, IDs estáveis; próxima 19A.3c.2 equipamentos/armas/armaduras/magic. Gate 19A aberto.


## Handoff 19A.3c.2

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_ITEMS.md](5ETOOLS_FUNCTIONAL_HOMEBREW_ITEMS.md). Itens concretos Brew em quatro kinds, identidade preservada, dependências/efeitos pendentes e ensaio ampliado. Próxima 19A.3c.3 acesso a magias e dependências qualificadas. Gate 19A aberto.


## Handoff 19A.3c.3

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_SPELLS.md](5ETOOLS_FUNCTIONAL_HOMEBREW_SPELLS.md). Acesso direto qualificado e parcial, referências/grants pendentes, ensaio ampliado. Próxima 19A.3c.4: dependências qualificadas entre fontes selecionadas; gate 19A aberto.


## Handoff 19A.3c.4

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_DEPENDENCIES.md](5ETOOLS_FUNCTIONAL_HOMEBREW_DEPENDENCIES.md). Fechamento de escopo declarado e referências em segunda passagem; materialização de copy/merge ainda pendente. Próxima 19A.3c.5 copies qualificados. Gate 19A aberto.


## Handoff 19A.3c.5

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_COPIES.md](5ETOOLS_FUNCTIONAL_HOMEBREW_COPIES.md). Materialização de copies qualificados e lineage vinculado ao plano; classless copy V3-only, sem herdar lookup de classes. Próxima 19A.3c.6 variantes e demais famílias. Gate 19A aberto.


## Handoff 19A.3c.5a

Correção TS2339 em staging V3: captura do lineage após narrowing, sem alterações de política. Ensaio anterior confirmou copy real. Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_COPIES.md](5ETOOLS_FUNCTIONAL_HOMEBREW_COPIES.md). Próxima 19A.3c.6 após CI verde.


## Handoff 19A.3c.6

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_VARIANTS.md](5ETOOLS_FUNCTIONAL_HOMEBREW_VARIANTS.md). Expansão qualificada por template/base emitida, evidência e IDs estáveis, revisão somente. Próxima 19A.3c.7 classes/subclasses/owners e demais famílias. Gate 19A aberto.


## Handoff 19A.3c.7

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_CLASSES.md](5ETOOLS_FUNCTIONAL_HOMEBREW_CLASSES.md). Grafo fechado de classes e features, progressão qualificada e acesso a magias por endpoint emitido. Próxima 19A.3c.8 origens e demais famílias; gate 19A aberto.


## Handoff 19A.3c.8

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_ORIGINS.md](5ETOOLS_FUNCTIONAL_HOMEBREW_ORIGINS.md). Origens com parent binding e condições customizadas isoladas. Próxima 19A.3c.9 monstros e consolidação. Gate 19A aberto.


## Handoff 19A.3c.9

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_CREATURES.md](5ETOOLS_FUNCTIONAL_HOMEBREW_CREATURES.md). Criaturas em revisão V3, stat blocks e legendary groups qualificados. Próxima 19A.3d consolidação de cobertura/metadata/seleção. Gate 19A aberto.


## Handoff 19A.3d.1

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_COVERAGE.md](5ETOOLS_FUNCTIONAL_HOMEBREW_COVERAGE.md). Cobertura integral por origem/família/fonte privada e metadata de fonte única preservada. Próxima 19A.3d.2 seleção/aprovação local e pendências. Gate 19A aberto.


## Handoff 19A.3d.2

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_LOCAL_REVIEW.md](5ETOOLS_FUNCTIONAL_HOMEBREW_LOCAL_REVIEW.md). Fluxo de worksheet/decisões locais, binding revalidado e ensaio descartável pela mesma API. Próxima 19A.3d.3 relatório acionável e readback. Gate 19A aberto.


## Handoff 19A.3d.3

Ver [5ETOOLS_FUNCTIONAL_PRIVATE_READBACK.md](5ETOOLS_FUNCTIONAL_PRIVATE_READBACK.md). Readback vinculado ao plano e relatório acionável privado. Próxima 19A.4: classificação/resolução de pendências e contrato de catálogo inicial. Gate 19A aberto; escopo real ainda requer decisão do proprietário.


## Handoff 19A.4a

Ver [5ETOOLS_FUNCTIONAL_AUXILIARY_CLASSIFICATION.md](5ETOOLS_FUNCTIONAL_AUXILIARY_CLASSIFICATION.md). Classificação de tabelas, modelos e evidência técnica; Foundry não é mecânica canônica. Próxima 19A.4b residual e disposição explícita. Gate 19A aberto.


## Handoff 19A.4b

Ver [5ETOOLS_FUNCTIONAL_AUXILIARY_DISPOSITION.md](5ETOOLS_FUNCTIONAL_AUXILIARY_DISPOSITION.md). Worksheet por grupo exato e decisão explícita vinculada ao manifesto. Próxima 19A.4c residual e contrato do catálogo inicial. Gate 19A aberto.


## Handoff 19A.4c

Ver [5ETOOLS_FUNCTIONAL_INITIAL_CATALOG_CONTRACT.md](5ETOOLS_FUNCTIONAL_INITIAL_CATALOG_CONTRACT.md). Identificados 868 adapters Foundry e contrato inicial privado com gates fail-closed. Próxima 19A.4d residual/dependências/reprodução. Gate 19A aberto.


## Handoff 19A.4d

Ver [5ETOOLS_FUNCTIONAL_TYPED_DEPENDENCIES.md](5ETOOLS_FUNCTIONAL_TYPED_DEPENDENCIES.md). Coleções auxiliares específicas e inventário de dependências tipadas do readback. Próxima 19A.4e residual, endpoints e reprodução. Gate 19A aberto.


## Handoff 19A.4e

Ver [5ETOOLS_FUNCTIONAL_REVIEW_REPRODUCTION.md](5ETOOLS_FUNCTIONAL_REVIEW_REPRODUCTION.md). Templates de criatura em revisão mecânica e comparador byte a byte de artefatos privados. Próxima 19A.4f: residual, ampliação de dependências e preparação de updates. Gate 19A aberto.


## Handoff 19A.4f

Ver [5ETOOLS_FUNCTIONAL_RAW_DEPENDENCIES.md](5ETOOLS_FUNCTIONAL_RAW_DEPENDENCIES.md). Tags/UIDs e seletores de magias sobre os packs efetivamente exportados, índice limitado a raízes selecionadas. Próxima 19A.4g: ampliar endpoints, residual e comparação incremental. Gate 19A aberto.


## Handoff 19A.4f.1

Corrigida fixture de adulteração com cópia independente de entrada/payload e teste distinto de integridade canônica. Ensaio real anterior aprovado; repetir Quality. Ver [5ETOOLS_FUNCTIONAL_RAW_DEPENDENCIES.md](5ETOOLS_FUNCTIONAL_RAW_DEPENDENCIES.md). Próxima 19A.4g após checks verdes.


## Handoff 19A.4g

Ver [5ETOOLS_FUNCTIONAL_REFERENCE_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_REFERENCE_ENDPOINTS.md). Endpoints de referência separados e vinculados a raízes selecionadas; próxima 19A.4h: versões, residual e comparação incremental. Gate 19A aberto.


## Handoff 19A.4h

Ver [5ETOOLS_FUNCTIONAL_VERSION_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_VERSION_ENDPOINTS.md). Identidades de versões emitidas separadas de seus pais mediante autorização e ledger. Próxima 19A.4i: medir delta, residual e comparação incremental. Gate 19A aberto.


## Handoff 19A.4h.1

Corrigido TS2352 na fixture de versões; ensaio real anterior aprovado (408 endpoints, 10 pendentes, 121 ambiguidades eliminadas). Ver [5ETOOLS_FUNCTIONAL_VERSION_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_VERSION_ENDPOINTS.md). Próxima 19A.4i após checks verdes.


## Handoff 19A.4i

Ver [5ETOOLS_FUNCTIONAL_INCREMENTAL_REVIEW_DELTA.md](5ETOOLS_FUNCTIONAL_INCREMENTAL_REVIEW_DELTA.md). Comparação privada de builds validados, sem aplicar atualizações ou inferir identidade estável. Próxima 19A.4j: impacto e residual. Gate 19A aberto.


## Handoff 19A.4j

Ver [5ETOOLS_FUNCTIONAL_INCREMENTAL_DEPENDENCY_IMPACT.md](5ETOOLS_FUNCTIONAL_INCREMENTAL_DEPENDENCY_IMPACT.md). Impacto reverso tipado por snapshot; alinhamento de identidade Main subrace sem nome. Próxima 19A.4k: aferição, residual e impacto raw. Gate 19A aberto.


## Handoff 19A.4k

Ver [5ETOOLS_FUNCTIONAL_RAW_IMPACT_AND_RESIDUAL.md](5ETOOLS_FUNCTIONAL_RAW_IMPACT_AND_RESIDUAL.md). Impacto raw direto separado de dependências tipadas e inventário privado de coleções residuais. Próxima 19A.4l: aferição, classificação por evidência e revisão de escopo. Gate 19A aberto.


## Handoff 19A.4l

Ver [5ETOOLS_FUNCTIONAL_RESIDUAL_CLASSIFICATION.md](5ETOOLS_FUNCTIONAL_RESIDUAL_CLASSIFICATION.md). Classificados por evidência os pares de índice de navegação Main e adaptador Brew específico, ainda auxiliares e sujeitos a disposição. Próxima 19A.4m: aferição, revisão de escopo e pendências. Gate 19A aberto.


## Handoff 19A.4m

Ver [5ETOOLS_FUNCTIONAL_SCOPE_REVIEW_QUEUE.md](5ETOOLS_FUNCTIONAL_SCOPE_REVIEW_QUEUE.md). Fila privada de decisões e trabalho por fonte/família, sem aprovação automática. Próxima 19A.4n: aferição e decisões explícitas de escopo. Gate 19A aberto.


## Handoff 19A.4n

Ver [5ETOOLS_FUNCTIONAL_ATTRIBUTION_WORKSHEET.md](5ETOOLS_FUNCTIONAL_ATTRIBUTION_WORKSHEET.md). Evidência privada de atribuição e decisões de escopo; próxima 19A.4o: coleções sem fonte e suporte compartilhado. Gate 19A aberto.


## Handoff 19A.4o

Ver [5ETOOLS_FUNCTIONAL_NEUTRAL_SUPPORT_EVIDENCE.md](5ETOOLS_FUNCTIONAL_NEUTRAL_SUPPORT_EVIDENCE.md). Evidência privada de suporte Main sem atribuição artificial, preservação por hash e proveniência. Próxima 19A.4p: aferição e disposição. Gate 19A aberto.


## Handoff 19A.4p

Ver [5ETOOLS_FUNCTIONAL_NEUTRAL_SUPPORT_DISPOSITION.md](5ETOOLS_FUNCTIONAL_NEUTRAL_SUPPORT_DISPOSITION.md). Disposição explícita do suporte neutro vinculada ao snapshot; próxima 19A.4q: decisões locais e reprodução. Gate 19A aberto.


## Handoff 19A.4q

Ver [5ETOOLS_FUNCTIONAL_PRIVATE_REPRODUCTION_WORKFLOW.md](5ETOOLS_FUNCTIONAL_PRIVATE_REPRODUCTION_WORKFLOW.md). Reprodução com raw report e CLI privado; marker dedicado, full inclui reprodução. Próxima 19A.4r: confirmar execução dupla e decisões de escopo. Gate 19A aberto.


## Handoff 19A.4r

Ver [5ETOOLS_FUNCTIONAL_SCOPE_BATCH_POLICY.md](5ETOOLS_FUNCTIONAL_SCOPE_BATCH_POLICY.md). Reprodução privada aprovada; política Homebrew em lote vinculada ao corpus. Próxima: decisão de escopo do proprietário e conversão dos gaps. Gate 19A aberto.


## Handoff 19A.4s

Decisão do proprietário: opção A, todo Main e Homebrew do snapshot. Ver [5ETOOLS_FUNCTIONAL_OWNER_SCOPE.md](5ETOOLS_FUNCTIONAL_OWNER_SCOPE.md). Seleção integral no ensaio, aprovação sintética restrita aos controles existentes. Próxima 19A.4t: conversão em escala e gaps reais. Gate 19A aberto.


## Handoff 19A.4s.1

Corrigida fixture de fonte nula Main com origin coerente. Ensaio real do escopo integral concluído: 1898 fontes nomeadas incluídas, 189681 observações selecionadas; 147 fontes Brew com identidade pendente e 1543 aguardando review além dos 15 controles sintéticos. Ver [5ETOOLS_FUNCTIONAL_OWNER_SCOPE.md](5ETOOLS_FUNCTIONAL_OWNER_SCOPE.md). Próxima 19A.4t após Quality/fast. Gate 19A aberto.


## Handoff 19A.4t

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_SCALE_BATCH.md](5ETOOLS_FUNCTIONAL_HOMEBREW_SCALE_BATCH.md). Coortes limitadas por edição para expandir conversão real do escopo integral, sem aprovações reais. Próxima 19A.4u: aferição e correção dos bloqueios. Gate 19A aberto.


## Handoff 19A.4u

Ver [5ETOOLS_FUNCTIONAL_RAW_NAMESPACE_ROUTING.md](5ETOOLS_FUNCTIONAL_RAW_NAMESPACE_ROUTING.md). Coorte ampliada aprovada, readback raw reconhece referências explícitas Brew para fontes exclusivamente Main, sem resolver colisões/defaults. Próxima 19A.4v: aferição e identidade de fontes. Gate 19A aberto.


## Handoff 19A.4v

Ver [5ETOOLS_FUNCTIONAL_CI_READ_OPTIMIZATION.md](5ETOOLS_FUNCTIONAL_CI_READ_OPTIMIZATION.md). Leitura Git em lote e cache privado limitado; medir ganho real antes de ampliar coorte. Próxima 19A.4w: aferição e identidade de fontes. Gate 19A aberto.


## Handoff 19A.4w

Ver [5ETOOLS_FUNCTIONAL_MAIN_DEPENDENCY_BATCH.md](5ETOOLS_FUNCTIONAL_MAIN_DEPENDENCY_BATCH.md). CI reduzido para 9m35s, contagens equivalentes; coorte adicional com dependências explícitas Main. Próxima 19A.4x: aferição e identidade física. Gate 19A aberto.


## Handoff 19A.4x

Ver [5ETOOLS_FUNCTIONAL_UNINDEXED_HOMEBREW_IDENTITY.md](5ETOOLS_FUNCTIONAL_UNINDEXED_HOMEBREW_IDENTITY.md). Recuperação de declarações físicas únicas e preservação de raízes não indexadas como referência de review. Próxima 19A.4y: aferição e caminho canônico. Gate 19A aberto.


## Handoff 19A.4y

Ver [5ETOOLS_FUNCTIONAL_PHYSICAL_HOMEBREW_CONVERSION.md](5ETOOLS_FUNCTIONAL_PHYSICAL_HOMEBREW_CONVERSION.md). 16 identidades recuperadas; rota canônica física com lane histórica preservada. Próxima 19A.4z: aferição e bloqueios. Gate 19A aberto.


## Handoff 19A.4z

Ver [5ETOOLS_FUNCTIONAL_MULTI_SOURCE_BATCH.md](5ETOOLS_FUNCTIONAL_MULTI_SOURCE_BATCH.md). 115 itens físicos adicionais; ampliação de coorte por arquivo multi-source completo. Próxima 19A.5a: includes e evidência de bloqueios físicos. Gate 19A aberto.


## Handoff 19A.5a

Ver [5ETOOLS_FUNCTIONAL_PHYSICAL_FALLBACK.md](5ETOOLS_FUNCTIONAL_PHYSICAL_FALLBACK.md). Preservação privada de raízes físicas bloqueadas, mantendo homebrewPending; ensaio real conjunto da coorte multi-source. Próxima 19A.5b: aferição, includes/otherSources e pacote incremental. Gate 19A aberto.


## Handoff 19A.5b

Ver [5ETOOLS_FUNCTIONAL_METADATA_DEPENDENCY_SCOPE.md](5ETOOLS_FUNCTIONAL_METADATA_DEPENDENCY_SCOPE.md). Includes com cobertura integral e dependências físicas vinculadas; otherSources preservado e bloqueado. Próxima 19A.5c: coorte e aferição. Gate 19A aberto.


## Handoff 19A.5b.1

Correção de tipos da fixture de includes e dependências físicas; produção inalterada. Ver [5ETOOLS_FUNCTIONAL_METADATA_DEPENDENCY_SCOPE.md](5ETOOLS_FUNCTIONAL_METADATA_DEPENDENCY_SCOPE.md). Próxima 19A.5c após Quality/fast.


## Handoff 19A.5c

Ver [5ETOOLS_FUNCTIONAL_DEPENDENCY_CLOSURE_BATCH.md](5ETOOLS_FUNCTIONAL_DEPENDENCY_CLOSURE_BATCH.md). Coorte transitivamente fechada por arquivo, com orçamento e preservação de controles; ensaio direcionado 19A.5b/5c. Próxima 19A.5d: aferição e materialização de pacote incremental. Gate 19A aberto.


## Handoff 19A.5d

Ver [5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md](5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md). Materialização privada de pacote incremental e reconstrução verificada. Próxima 19A.5e: impacto e ensaio de aplicação. Gate 19A aberto.


## Handoff 19A.5e

Ver [5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md](5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md). Impacto tipado obrigatório em novos pacotes v2 e raw com par de snapshots; recomputação no destino. Próxima 19A.5f: ensaio incremental real dedicado. Gate 19A aberto.


## Handoff 19A.5e.1

Correção de fixture Main no ensaio incremental raw; projeção upstreamSpell conforme conversor real. Ver [5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md](5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md). Próxima 19A.5f após Quality/fast.


## Handoff 19A.5f

Ver [5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md](5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md). Ensaio incremental dedicado com dois builds reais e impacto snapshot-bound, mesma base upstream e coortes distintas. Próxima 19A.5g: aferição e fechamento do contrato incremental. Gate 19A aberto.


## Handoff 19A.5g

Ver [5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md](5ETOOLS_FUNCTIONAL_INCREMENTAL_PACKAGE.md). Ensaio real V2 aprovado; v3 evita retransmissão de referências com mudança só de envelope, mediante hash alvo exato. Próxima 19A.5h: aferição em marco apropriado e lacunas de cobertura/identidade. Gate 19A aberto.


## Handoff 19A.5h

Ver [5ETOOLS_FUNCTIONAL_PARTIAL_INDEX_IDENTITY.md](5ETOOLS_FUNCTIONAL_PARTIAL_INDEX_IDENTITY.md). Recuperação explícita de declaração omitida em arquivo parcialmente indexado; próxima 19A.5i coorte e aferição real. Gate 19A aberto.


## Handoff 19A.5i

Ver [5ETOOLS_FUNCTIONAL_PARTIAL_INDEX_BATCH.md](5ETOOLS_FUNCTIONAL_PARTIAL_INDEX_BATCH.md). Coorte completa por arquivo parcialmente indexado; ensaio direcionado para aferir 19A.5h/5i. Próxima 19A.5j: aferição e identidades residuais. Gate 19A aberto.


## Handoff 19A.5j

Ver [5ETOOLS_FUNCTIONAL_IDENTITY_RECONCILIATION.md](5ETOOLS_FUNCTIONAL_IDENTITY_RECONCILIATION.md). Coorte parcial sem candidatos reais; reconciliação de ocorrências Main/Brew por identidade e igualdade raw, sem alias. Próxima 19A.5k: tratamento explícito e cobertura pendente em escala. Gate 19A aberto.


## Handoff 19A.5k

Ver [5ETOOLS_FUNCTIONAL_PENDING_MATERIALIZATION.md](5ETOOLS_FUNCTIONAL_PENDING_MATERIALIZATION.md). Materialização privada de ocorrências selecionadas sem saída e vínculo de evidência de equivalência; ensaio real direcionado. Próxima 19A.5l: aferição e conversão de gaps em escala. Gate 19A aberto.


## Handoff 19A.5l

Ver [5ETOOLS_FUNCTIONAL_CLASS_SCALE_BATCH.md](5ETOOLS_FUNCTIONAL_CLASS_SCALE_BATCH.md). Zero equivalências reais; 158739 pendências materializáveis. Ampliação direcionada à maior família pendente, classes, com orçamento por edição e coortes anteriores preservadas. Próxima 19A.5m: aferição e correções de escala. Gate 19A aberto.


## Handoff 19A.5m

Ver [5ETOOLS_FUNCTIONAL_CREATURE_SCALE_BATCH.md](5ETOOLS_FUNCTIONAL_CREATURE_SCALE_BATCH.md). Ampliação de classes aprovada; validação por endpoints e coorte de criaturas. Próxima 19A.5n: aferição e bloqueios de projeção/escala. Gate 19A aberto.


## Handoff 19A.5n

Ver [5ETOOLS_FUNCTIONAL_ITEM_SCALE_BATCH.md](5ETOOLS_FUNCTIONAL_ITEM_SCALE_BATCH.md). Coorte criaturas aprovada; evidência editorial de publicação preservada sem alias; nova coorte de itens. Próxima 19A.5o: aferição, bloqueios comprovados e escala. Gate 19A aberto.


## Handoff 19A.5o

Ver [5ETOOLS_FUNCTIONAL_FEATURE_SPELL_SCALE_BATCH.md](5ETOOLS_FUNCTIONAL_FEATURE_SPELL_SCALE_BATCH.md). Correção editorial de criaturas comprovada; expansão conjunta de features e magias sob orçamento compartilhado. Próxima 19A.5p: aferição e bloqueios de acesso/owner. Gate 19A aberto.


## Handoff 19A.5p

Ver [5ETOOLS_FUNCTIONAL_SPELL_MISSING_CLASS.md](5ETOOLS_FUNCTIONAL_SPELL_MISSING_CLASS.md). Retenção V3-only de magias com declarações qualificadas de classe ausente; sem concessão de acesso, coorte inalterada. Próxima 19A.5q: aferição e custo CI, owner de optionalfeature ainda pendente. Gate 19A aberto.


## Handoff 19A.5q

Ver [5ETOOLS_FUNCTIONAL_REFERENCE_SINGLE_PASS.md](5ETOOLS_FUNCTIONAL_REFERENCE_SINGLE_PASS.md). Magia recuperada, auditoria 8m53s. Conversão de referências em passagem única com verificação integral, sem alterar coortes. Próxima 19A.5r: aferição e vínculos explícitos de optionalfeature. Gate 19A aberto.


## Handoff 19A.5r

Ver [5ETOOLS_FUNCTIONAL_OPTIONAL_OWNER_EVIDENCE.md](5ETOOLS_FUNCTIONAL_OPTIONAL_OWNER_EVIDENCE.md). Paridade de contagens confirmada; contexto explícito de owner de optionalfeature, sem grant. Próxima 19A.5s: aferição e ampliação baseada em evidência. Gate 19A aberto.


## Handoff 19A.5s

Ver [5ETOOLS_FUNCTIONAL_OPTIONAL_SELECTOR_EVIDENCE.md](5ETOOLS_FUNCTIONAL_OPTIONAL_SELECTOR_EVIDENCE.md). 24 contextos explícitos confirmados; candidatos locais de progressão sem grant. Próxima 19A.5t: aferição e consulta privada de pendentes. Gate 19A aberto.


## Handoff 19A.5t

Ver [5ETOOLS_FUNCTIONAL_PENDING_CONSULTATION.md](5ETOOLS_FUNCTIONAL_PENDING_CONSULTATION.md). 63 candidatos de seleção confirmados; consulta privada offline dos registros outputless com verificação raw sob demanda. Próxima 19A.5u: aferição e contrato de consulta inicial. Gate 19A aberto.


## Handoff 19A.5u

Ver [5ETOOLS_FUNCTIONAL_CONSULTATION_COVERAGE.md](5ETOOLS_FUNCTIONAL_CONSULTATION_COVERAGE.md). 143108 indexados confirmados; contrato inicial distingue ocorrência representada, consulta verificada e prontidão mecânica. Próxima 19A.5v: aferição e overhead/persistência. Gate 19A aberto.


### Correção 19A.5u

TS7053 em fixture de consulta corrigido por tupla literal. Auditoria real aprovada: 189681/189681 selecionadas com representação ou consulta privada verificada; não equivale à ativação ou cobertura do denominador observado. Próxima 19A.5v após Quality verde.


## Handoff 19A.5v

Ver [5ETOOLS_FUNCTIONAL_UNATTRIBUTED_EVIDENCE.md](5ETOOLS_FUNCTIONAL_UNATTRIBUTED_EVIDENCE.md). Corpus selecionado integralmente representado/consultável em revisão; preservação privada das 5778 ocorrências sem atribuição, sem alterar seleção. Próxima 19A.5w: aferição e overhead de reconstruções. Gate 19A aberto.


## Handoff 19A.5w

Ver [5ETOOLS_FUNCTIONAL_OBSERVED_COVERAGE.md](5ETOOLS_FUNCTIONAL_OBSERVED_COVERAGE.md). 5778 evidências confirmadas; contrato observado sem promoção e sessão de disposição neutra sem reconstruções redundantes. Próxima 19A.5x: aferição e plano de fechamento/persistência. Gate 19A aberto.


## Handoff 19A.5x

Ver [5ETOOLS_FUNCTIONAL_PERSISTED_CONSULTATION.md](5ETOOLS_FUNCTIONAL_PERSISTED_CONSULTATION.md). Cobertura observada integral confirmada; reabertura privada do JSONL e matriz de fechamento. Próxima 19A.5y: integração CLI e aferição real, sem promoção. Gate 19A aberto.


## Handoff 19A.5y

Ver [5ETOOLS_FUNCTIONAL_PENDING_ARCHIVE_CLI.md](5ETOOLS_FUNCTIONAL_PENDING_ARCHIVE_CLI.md). CLI privado e ensaio real por marcador dedicado; próxima 19A.5z: aferição e retomada da conversão Homebrew em escala. Gate 19A aberto.


## Handoff 19A.5z

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_REVIEW_QUEUE.md](5ETOOLS_FUNCTIONAL_HOMEBREW_REVIEW_QUEUE.md). Arquivo real verificado; fila privada de revisão integral e lote adicional de classes. Próxima 19A.6a: aferição e tratamento por rotas. Gate 19A aberto.


## Handoff 19A.6a

Ver [5ETOOLS_FUNCTIONAL_DEPENDENCY_REVIEW_PROPOSAL.md](5ETOOLS_FUNCTIONAL_DEPENDENCY_REVIEW_PROPOSAL.md). Fila aferida e proposta privada de fechamento de dependências priorizada por classes, com expansão limitada. Próxima 19A.6b: aferição e avanço por rotas. Gate 19A aberto.


## Handoff 19A.6b

Ver [5ETOOLS_FUNCTIONAL_MULTISOURCE_REVIEW_PROPOSAL.md](5ETOOLS_FUNCTIONAL_MULTISOURCE_REVIEW_PROPOSAL.md). Propostas multifonte completas, expansão limitada e preservação dos controles. Próxima 19A.6c: aferição e materialização de dependências. Gate 19A aberto.


## Handoff 19A.6c

Ver [5ETOOLS_FUNCTIONAL_DEPENDENCY_MATERIALIZATION_EVIDENCE.md](5ETOOLS_FUNCTIONAL_DEPENDENCY_MATERIALIZATION_EVIDENCE.md). Evidência de endpoints diretos e distinção de pendência de semântica, sem ampliar coortes. Próxima 19A.6d: aferição e materialização restante. Gate 19A aberto.


## Handoff 19A.6d

Ver [5ETOOLS_FUNCTIONAL_FILE_DEPENDENCY_READBACK.md](5ETOOLS_FUNCTIONAL_FILE_DEPENDENCY_READBACK.md). 554 refinamentos confirmados, 324 pendências; readback qualifica referências e localiza saídas ausentes. Próxima 19A.6e: correção baseada no resultado. Gate 19A aberto.


## Handoff 19A.6e

Ver [5ETOOLS_FUNCTIONAL_FILE_DEPENDENCY_REPAIR_INPUTS.md](5ETOOLS_FUNCTIONAL_FILE_DEPENDENCY_REPAIR_INPUTS.md). Readback confirma 13 alvos outputless, 51 definições e 415 saídas diretas; entradas privadas verificadas de reparo e agregados por causa. Próxima 19A.6f: corrigir conversor identificado. Gate 19A aberto.


## Handoff 19A.6f

Ver [5ETOOLS_FUNCTIONAL_OPTIONAL_FEATURE_TYPE_REVIEW.md](5ETOOLS_FUNCTIONAL_OPTIONAL_FEATURE_TYPE_REVIEW.md). 13 alvos optionalfeature; projeção genérica estritamente ligada ao raw e diagnóstico detalhado. Próxima 19A.6g: aferição e correção dos remanescentes. Gate 19A aberto.


## Handoff 19A.6g

Ver [5ETOOLS_FUNCTIONAL_OPTIONAL_FEATURE_PUBLICATION_REVIEW.md](5ETOOLS_FUNCTIONAL_OPTIONAL_FEATURE_PUBLICATION_REVIEW.md). Causa confirmada publicationRelationshipPending, preservação editorial direta sem aliases. Próxima 19A.6h: aferir correção e qualificar definições. Gate 19A aberto.


### Correção 19A.6g

Corpus aprovado: 13 optional features recuperadas, 196 consumidores beneficiados, 0 alvos sem saída. Quality falhou por digest(undefined) no teste de remoção de evidência; guarda corrigida sem relaxar teste. Ver handoff 19A.6g. Próxima 19A.6h após checks.


## Handoff 19A.6h

Ver [5ETOOLS_FUNCTIONAL_DEFINITION_DEPENDENCY_REVIEW.md](5ETOOLS_FUNCTIONAL_DEFINITION_DEPENDENCY_REVIEW.md). Qualificação de definições validadas na montagem/readback, sem grant; próxima 19A.6i: aferição e includes. Gate 19A aberto.


## Handoff 19A.6i

Ver [5ETOOLS_FUNCTIONAL_INCLUDE_COLLECTION_REVIEW.md](5ETOOLS_FUNCTIONAL_INCLUDE_COLLECTION_REVIEW.md). 75 definições qualificadas no corpus, includes integral sem merge. Próxima 19A.6j: aferição e estratégia de escala. Gate 19A aberto.


## Handoff 19A.6j

Ver [5ETOOLS_FUNCTIONAL_STANDALONE_REVIEW_WAVES.md](5ETOOLS_FUNCTIONAL_STANDALONE_REVIEW_WAVES.md). Zero materialization pending entre 878 consumidores; partição integral standalone e primeira onda maior, razões de bloqueio de escopo. Próxima 19A.6k: aferição e correções reais. Gate 19A aberto.


## Handoff 19A.6k

Ver [5ETOOLS_FUNCTIONAL_STANDALONE_WAVE_EXECUTION.md](5ETOOLS_FUNCTIONAL_STANDALONE_WAVE_EXECUTION.md). Primeira onda confirmada (+4931 itens, -5007 pendências), rotação não cumulativa e métricas por onda. Próxima 19A.6l: aferir segunda onda, atacar blockers efetivos. Gate 19A aberto.


## Handoff 19A.6l

Ver [5ETOOLS_FUNCTIONAL_DIRECT_PUBLICATION_REVIEW.md](5ETOOLS_FUNCTIONAL_DIRECT_PUBLICATION_REVIEW.md). Wave 2 confirmou 1180 outputless classic e 617 bloqueios editoriais no ensaio; extensão direta da preservação a feat/spell/item/baseitem e métricas isoladas. Próxima 19A.6m: aferir correção, classes e otimização CI. Gate 19A aberto.


## Handoff 19A.6m

Ver [5ETOOLS_FUNCTIONAL_CLASS_PUBLICATION_REVIEW.md](5ETOOLS_FUNCTIONAL_CLASS_PUBLICATION_REVIEW.md). Onda 2: 1180→677 outputless; preservação editorial de classes sem relaxar grafo e reuso do índice parental. Próxima 19A.6n: aferição e blockers remanescentes. Gate 19A aberto.


## Handoff 19A.6n

Ver [5ETOOLS_FUNCTIONAL_ORIGIN_PUBLICATION_REVIEW.md](5ETOOLS_FUNCTIONAL_ORIGIN_PUBLICATION_REVIEW.md). Onda 2: 677→206 outputless, classes recuperadas; evidência editorial de origins e diagnóstico item type. Próxima 19A.6o: aferição e definições. Gate 19A aberto.


## Handoff 19A.6o

Ver [5ETOOLS_FUNCTIONAL_CUSTOM_ITEM_TYPE_REVIEW.md](5ETOOLS_FUNCTIONAL_CUSTOM_ITEM_TYPE_REVIEW.md). Onda 2: 206→166 outputless, 40 origins recuperados; qualificação restrita de tipos custom e diagnóstico residual. Próxima 19A.6p: aferir e priorizar bloqueios restantes. Gate 19A aberto.


## Handoff 19A.6p

Ver [5ETOOLS_FUNCTIONAL_UNLISTED_SPELL_REVIEW.md](5ETOOLS_FUNCTIONAL_UNLISTED_SPELL_REVIEW.md). Dois tipos custom recuperados nos controles; preservação de spells sem lista direta exclusivamente V3 e diagnósticos residuais. Próxima 19A.6q: aferição e decisão de preservação não projetável. Gate 19A aberto.


## Handoff 19A.6q

Ver [5ETOOLS_FUNCTIONAL_CANONICAL_FALLBACK_REVIEW.md](5ETOOLS_FUNCTIONAL_CANONICAL_FALLBACK_REVIEW.md). 303 spells recuperadas globalmente, 33 na onda 2; fallback consultável para raízes canônicas vinculadas sem saída, mantém homebrewPending. Próxima 19A.6r: aferição e execução privada de ondas. Gate 19A aberto.


## Handoff 19A.6r

Ver [5ETOOLS_FUNCTIONAL_PRIVATE_WAVE_DECISIONS.md](5ETOOLS_FUNCTIONAL_PRIVATE_WAVE_DECISIONS.md). Fallback +492 refs, sem mudança mecânica; templates centralizados e apply-waves privado com decisões explícitas. Próxima 19A.6s: validar fluxo real e ampliar revisão em escala. Gate 19A aberto.


## Handoff 19A.6s

Ver [5ETOOLS_FUNCTIONAL_GROUPED_REVIEW_DECISIONS.md](5ETOOLS_FUNCTIONAL_GROUPED_REVIEW_DECISIONS.md). Pacotes completos por arquivo e composição pinned de ondas/grupos com paridade de decisões sintéticas, uma conversão. Próxima 19A.6t: aferir e preparar prontidão. Gate 19A aberto.


## Handoff 19A.6t

Ver [5ETOOLS_FUNCTIONAL_REVIEW_READINESS.md](5ETOOLS_FUNCTIONAL_REVIEW_READINESS.md). Paridade de composição confirmada; relatório privado por fonte/rota/linha e critérios de passagem. Próxima 19A.6u: evidências de identidade e revisão em escala. Gate 19A aberto.


## Handoff 19A.6u

Ver [5ETOOLS_FUNCTIONAL_SOURCE_IDENTITY_EVIDENCE.md](5ETOOLS_FUNCTIONAL_SOURCE_IDENTITY_EVIDENCE.md). Readiness 29399 Brew bound sem outputless; 131 identidades pendentes, 7 com 31 linhas, 124 sem linhas selecionadas. Relatório privado de índice/declaração/namespace e rotas. Próxima 19A.6v: aferir evidência e tratar casos com conteúdo. Gate 19A aberto.


## Handoff 19A.6v

Ver [5ETOOLS_FUNCTIONAL_MULTI_PHYSICAL_DECLARATION_REVIEW.md](5ETOOLS_FUNCTIONAL_MULTI_PHYSICAL_DECLARATION_REVIEW.md). Sete fontes com conteúdo todas declarationReview; recuperação estrita multifonte física e diagnóstico cruzado. Próxima 19A.6w: aferir e tratar declarações residuais. Gate 19A aberto.


## Handoff 19A.6w

Ver [5ETOOLS_FUNCTIONAL_ISOLATED_PHYSICAL_REVIEW.md](5ETOOLS_FUNCTIONAL_ISOLATED_PHYSICAL_REVIEW.md). Sete fontes com declaração literal no arquivo, sem recuperação completa; rota isolada exclusivamente referencial e ensaio descartável. Próxima 19A.6x: aferir e priorizar atribuição. Gate 19A aberto.


## Handoff 19A.6x

Ver [5ETOOLS_FUNCTIONAL_HOMEBREW_SHARED_SUPPORT.md](5ETOOLS_FUNCTIONAL_HOMEBREW_SHARED_SUPPORT.md). Sete identidades isoladas recuperadas, 31 referências novas; classificação conservadora de índice e declarações compartilhadas Homebrew. Próxima 19A.6y: aferir e priorizar atribuição residual. Gate 19A aberto.


## Handoff 19A.6y

Ver [5ETOOLS_FUNCTIONAL_GENERATED_SUPPORT_REVIEW.md](5ETOOLS_FUNCTIONAL_GENERATED_SUPPORT_REVIEW.md). 6x.1 checks aprovados; índices gerados de metadata, propriedades e timestamps classificados por shape estrito, residual agregado. Próxima 19A.6z: aferir e tratar residual. Gate 19A aberto.


## Handoff 19A.6z

Ver [5ETOOLS_FUNCTIONAL_NEUTRAL_SUPPORT_BATCHES.md](5ETOOLS_FUNCTIONAL_NEUTRAL_SUPPORT_BATCHES.md). 4498/5778 suporte classificado, 1280 residual; composição explícita por lote. Próxima 19A.7a: tratar residual de coleções e suporte. Gate 19A aberto.


## Handoff 19A.7a

Ver [5ETOOLS_FUNCTIONAL_MAIN_RESIDUAL_COLLECTIONS.md](5ETOOLS_FUNCTIONAL_MAIN_RESIDUAL_COLLECTIONS.md). Quatro estruturas Main somam 825 registros sem source; classificação exata e ensaio de paridade dos lotes. Próxima 19A.7b: aferir e investigar outros suportes. Gate 19A aberto.


## Handoff 19A.7b

Ver [5ETOOLS_FUNCTIONAL_MAIN_LOOKUP_SUPPORT.md](5ETOOLS_FUNCTIONAL_MAIN_LOOKUP_SUPPORT.md). 5323/5778 classificados e 15 lotes equivalentes a 4429 grupos confirmados. Índices Main classificados com contrato estrito. Próxima 19A.7c: metadata residual e aferição conjunta. Gate 19A aberto.


## Handoff 19A.7c

Ver [5ETOOLS_FUNCTIONAL_MAIN_FILE_METADATA.md](5ETOOLS_FUNCTIONAL_MAIN_FILE_METADATA.md). Metadados Main de dependências, cópias internas e referências entre fontes preservados sob contrato estrito; auditoria conjunta 7b/7c solicitada. Próxima 19A.7d: aferição, inventário residual e plano de disposição real. Gate 19A aberto.


## Handoff 19A.7d

Ver [5ETOOLS_FUNCTIONAL_NEUTRAL_REVIEW_GUIDE.md](5ETOOLS_FUNCTIONAL_NEUTRAL_REVIEW_GUIDE.md). 5657/5778 classificados, 121 residuais; diagnóstico estrutural agregado e roteiro privado de disposição sem aprovação. Próxima 19A.7e: aferir estruturas residuais e fechar classificação por evidência. Gate 19A aberto.


## Handoff 19A.7e

Ver [5ETOOLS_FUNCTIONAL_EXTENDED_METADATA_SUPPORT.md](5ETOOLS_FUNCTIONAL_EXTENDED_METADATA_SUPPORT.md). Ampliação Main por caminhos/kinds observados e preservação literal de display name Brew com whitespace; diagnóstico de suportes raiz Brew. Próxima 19A.7f: aferição e casos residuais. Gate 19A aberto.


## Handoff 19A.7f

Ver [5ETOOLS_FUNCTIONAL_SCHEMA_DECLARATION_SUPPORT.md](5ETOOLS_FUNCTIONAL_SCHEMA_DECLARATION_SUPPORT.md). 5722/5778 classificados confirmados, três metadados Main e declaração técnica Brew tratados com guard exato. Próxima 19A.7g: diagnóstico privado de remanescentes e disposição explícita. Gate 19A aberto.


## Handoff 19A.7g

Ver [5ETOOLS_FUNCTIONAL_PRIVATE_RESIDUAL_REVIEW.md](5ETOOLS_FUNCTIONAL_PRIVATE_RESIDUAL_REVIEW.md). Inventário privado dos registros residuais vinculado a readback e worksheet, sem decisão implícita; auditoria conjunta 7f/7g. Próxima 19A.7h: aferir remanescentes e definir disposição explícita ou bloqueio por evidência insuficiente. Gate 19A aberto.


## Handoff 19A.7h

Ver [5ETOOLS_FUNCTIONAL_RESIDUAL_DISPOSITION.md](5ETOOLS_FUNCTIONAL_RESIDUAL_DISPOSITION.md). 5756/5778 classificados confirmados, Main sem residual, 22 Brew bloqueados. Decisões privadas registram somente ações de revisão com vínculo ao raw. Próxima 19A.7i: integrar contabilidade de disposição neutra/residual e distinguir gate de atribuição dos demais gates. Gate 19A aberto.


## Handoff 19A.7i

Ver [5ETOOLS_FUNCTIONAL_ATTRIBUTION_DISPOSITION_GATE.md](5ETOOLS_FUNCTIONAL_ATTRIBUTION_DISPOSITION_GATE.md). Contabilidade exata entre suporte classificado e residual, decisões privadas e blockers de atribuição separados do gate de ativação. Próxima 19A.7j: aferir 7h/7i, revisar disposição real e planejar trabalho especializado. Gate 19A aberto.


## Handoff 19A.7j

Ver [5ETOOLS_FUNCTIONAL_ATTRIBUTION_WORK_QUEUE.md](5ETOOLS_FUNCTIONAL_ATTRIBUTION_WORK_QUEUE.md). Contabilidade real sem decisões e sintética confirmadas; bundle privado único e filas especializadas vinculadas às decisões, sem alterar gate de ativação. Próxima 19A.7k: aferir filas no corpus e integrar encaminhamento com contratos de revisão especializados. Gate 19A aberto.


## Handoff 19A.7k

Ver [5ETOOLS_FUNCTIONAL_ATTRIBUTION_SPECIALIST_INPUTS.md](5ETOOLS_FUNCTIONAL_ATTRIBUTION_SPECIALIST_INPUTS.md). Entradas privadas de revisão especializada com raw verificado e contratos de consulta/dependência/mecânica; auditoria conjunta 7j/7k. Próxima 19A.7l: aferir e implementar verificação concreta das declarações de dependência Main, começando por índices de arquivos. Gate 19A aberto.


## Handoff 19A.7l

Ver [5ETOOLS_FUNCTIONAL_MAIN_FILE_INDEX_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_MAIN_FILE_INDEX_ENDPOINTS.md). Verificação física dos destinos Main e correspondência raw/plano/ledger, sem resolver identidade ou semântica. Próxima 19A.7m: metadados de dependência/cópias e aferição conjunta. Gate 19A aberto.


## Handoff 19A.7m

Ver [5ETOOLS_FUNCTIONAL_MAIN_METADATA_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_MAIN_METADATA_ENDPOINTS.md). Evidência física de declarações Main por índice exato, escopo de cópias e pares otherSources; auditoria conjunta 7l/7m. Próxima 19A.7n: aferir e tratar índices Homebrew de fontes e propriedades. Gate 19A aberto.


## Handoff 19A.7n

Ver [5ETOOLS_FUNCTIONAL_BREW_INDEX_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_BREW_INDEX_ENDPOINTS.md). Verificação dos índices Brew de fonte/propriedade, com correspondência exata de declaração e cobertura física. Próxima 19A.7o: aferir Brew e tratar as pendências de índices Main e declarações compartilhadas Brew. Gate 19A aberto.


## Handoff 19A.7o

Ver [5ETOOLS_FUNCTIONAL_SHARED_DECLARATION_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_SHARED_DECLARATION_ENDPOINTS.md). Contratos Main fluff e diagnósticos de pendência por família/kind; verificação inversa das declarações compartilhadas Brew; auditoria conjunta 7n/7o. Próxima 19A.7p: aferir endpoints, tratar divergências comprovadas e verificar lookup/tag/access Main. Gate 19A aberto.


## Handoff 19A.7p

Ver [5ETOOLS_FUNCTIONAL_MAIN_LOOKUP_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_MAIN_LOOKUP_ENDPOINTS.md). Auditoria 7o confirmou 116/116 metadados Main; lookup/tag/access com candidatos físicos qualificados, pendências explícitas. Próxima 19A.7q: aferir lookup e validar navegação de publicação/DM screen, agrupar corpus. Gate 19A aberto.


## Handoff 19A.7q

Ver [5ETOOLS_FUNCTIONAL_MAIN_NAVIGATION_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_MAIN_NAVIGATION_ENDPOINTS.md). Navegação gerada Quick/DM Screen com vínculos raw/ledger e validação de headers; auditoria conjunta 7p/7q. Próxima 19A.7r: aferir lookup/navegação e implementar evidência de consulta de metadata Brew (basename e declarações), incluindo diagnóstico dos remanescentes. Gate 19A aberto.


## Handoff 19A.7r

Ver [5ETOOLS_FUNCTIONAL_BREW_METADATA_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_BREW_METADATA_ENDPOINTS.md). Navegação Main 87/87; lookup Main 17600/26045 candidatos físicos,8445 pendentes. Evidência de metadata Brew por basename, testemunho de timestamp e campos declarados. Próxima 19A.7s: validar diferenças de identidade física Main (incluindo registros duplicados por projeções auxiliares) e aferir metadata Brew em corpus agrupado. Gate 19A aberto.


## Handoff 19A.7s

Ver [5ETOOLS_FUNCTIONAL_MAIN_LOOKUP_PROJECTION_ROLES.md](5ETOOLS_FUNCTIONAL_MAIN_LOOKUP_PROJECTION_ROLES.md). Projeções Foundry separadas dos candidatos de regras sem exclusão de ocorrências ou escolha de identidade ambígua. Auditoria conjunta 7r/7s. Próxima 19A.7t: aferir resultados, tratar identidade de subraças e formatos de hash específicos com evidência upstream, e diagnosticar pendências Brew. Gate 19A aberto.


## Handoff 19A.7t

Ver [5ETOOLS_FUNCTIONAL_MAIN_LOOKUP_QUALIFIED_IDENTITIES.md](5ETOOLS_FUNCTIONAL_MAIN_LOOKUP_QUALIFIED_IDENTITIES.md). Corpus 7s: 24621/26045 candidatos físicos, Brew 1107/1319 registros; 212 campos publicationTimestamp pendentes. Identidade de subraça por nome mesclado e pai qualificado, hash por contratos observados. Próxima 19A.7u: investigar timestamp p Brew e redirecionamentos remanescentes; auditoria conjunta 7t/7u. Gate 19A aberto.


## Handoff 19A.7u

Ver [5ETOOLS_FUNCTIONAL_BREW_PUBLICATION_TIMESTAMP.md](5ETOOLS_FUNCTIONAL_BREW_PUBLICATION_TIMESTAMP.md). Timestamp p Brew por contrato do gerador fixado; diagnóstico de redirects Main por página, sem promoção semântica. Corpus conjunto 7t/7u wave 2. Próxima 19A.7v: aferir deltas e tratar destinos residuais sob evidência upstream. Gate 19A aberto.


## Handoff 19A.7v

Ver [5ETOOLS_FUNCTIONAL_MAIN_DERIVED_LOOKUP_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_MAIN_DERIVED_LOOKUP_ENDPOINTS.md). Corpus 7u: 25499/26045 físicos, Brew metadata integralmente verificado. Grupos de itens e subraça sem nome; pares derivados de itens preservados como evidência pendente, sem confundir com raiz física. Próxima 19A.7w: proveniência dos outputs de conversão e aferição conjunta. Gate 19A aberto.


## Handoff 19A.7w

Ver [5ETOOLS_FUNCTIONAL_MAIN_VARIANT_OUTPUT_EVIDENCE.md](5ETOOLS_FUNCTIONAL_MAIN_VARIANT_OUTPUT_EVIDENCE.md). Vínculo privado de pares derivados com outputs de conversão readback-verified, sem promoção de candidatos físicos/semânticos. Auditoria conjunta 7v/7w wave 2. Próxima 19A.7x: aferir e tratar pendências residuais. Gate 19A aberto.


## Handoff 19A.7x

Ver [5ETOOLS_FUNCTIONAL_LOOKUP_AND_BREW_INDEX_EVIDENCE.md](5ETOOLS_FUNCTIONAL_LOOKUP_AND_BREW_INDEX_EVIDENCE.md). Corpus 7w: 25537 físicos + 508 pares derivados com output único, Brew metadata completo. Partições explícitas de evidência e tratamento estrutural de includes/unlisted conforme gerador. Próxima 19A.7y: endpoint Main vazio, remanescentes Brew e corpus conjunto. Gate 19A aberto.


## Handoff 19A.7y

Ver [5ETOOLS_FUNCTIONAL_MAIN_EMPTY_INDEX_SCOPE.md](5ETOOLS_FUNCTIONAL_MAIN_EMPTY_INDEX_SCOPE.md). Evidência do escopo vazio bestiary por metadata otherSources e raízes externas verificadas, sem executar merge. Corpus conjunto 7x/7y wave 2. Próxima 19A.7z: aferir resultados e tratar residuais de atribuição/índices. Gate 19A aberto.


## Handoff 19A.7z

Ver [5ETOOLS_FUNCTIONAL_BREW_NPM_TOOLING_SUPPORT.md](5ETOOLS_FUNCTIONAL_BREW_NPM_TOOLING_SUPPORT.md). Corpus 7y confirma evidência integral dos índices Main/Brew e metadata Brew, sem fechamento semântico. Classificação técnica dos 18 campos npm Brew, decisão explícita; estimados quatro residuais. Próxima 19A.8a: investigar residuais e consolidar cobertura especializada. Gate 19A aberto.


## Handoff 19A.8a

Ver [5ETOOLS_FUNCTIONAL_SPECIALIST_COVERAGE.md](5ETOOLS_FUNCTIONAL_SPECIALIST_COVERAGE.md). Classificação de metadata Brew de teste e consolidação privada dos sete verificadores especializados, com partição de linhas e unidades distintas. Corpus conjunto 7z/8a wave 2. Próxima 19A.8b: aferir e tratar residuais e verificadores pendentes. Gate 19A aberto.


## Handoff 19A.8b

Ver [5ETOOLS_FUNCTIONAL_MECHANICAL_SUPPORT_EVIDENCE.md](5ETOOLS_FUNCTIONAL_MECHANICAL_SUPPORT_EVIDENCE.md). Corpus 8a: 5777/5778 classificados, 3576/3761 specialist rows cobertos; 185 mechanical agora com verificador estrutural, ainda sem consumers/semântica. Próxima 19A.8c: URI residual e corpus agrupado, contratos semânticos. Gate 19A aberto.


## Handoff 19A.8c

Ver [5ETOOLS_FUNCTIONAL_LINKED_LOOT_ENDPOINTS.md](5ETOOLS_FUNCTIONAL_LINKED_LOOT_ENDPOINTS.md). Segunda URI schema Brew confirmada no pinned; evidência de endpoints de loot por output derivado/readback e tabela física. Corpus conjunto 8b/8c wave 2. Próxima 19A.8d: aferir e delimitar obrigações semânticas. Gate 19A aberto.


## Handoff 19A.8d

Ver [5ETOOLS_FUNCTIONAL_SPECIALIST_OBLIGATIONS.md](5ETOOLS_FUNCTIONAL_SPECIALIST_OBLIGATIONS.md). Corpus 8c confirma zero residual e 3761/3761 relatórios, 30 linked loot edges pendentes. Ledger de obrigações semânticas por rota/owner, sem fechamento automático. Próxima 19A.8e: investigar divergências de outputs loot e planejar fechamento dos blockers 19A. Gate 19A aberto.


## Handoff 19A.8e

Ver [5ETOOLS_FUNCTIONAL_LINKED_LOOT_NAME_EVIDENCE.md](5ETOOLS_FUNCTIONAL_LINKED_LOOT_NAME_EVIDENCE.md). Diagnóstico dos 29 nomes de loot com bônus em sufixo e witness restrito de prefixo classic, sem alias automático. Corpus conjunto 8d/8e wave 2. Próxima 19A.8f: aferir e organizar fechamento por blockers. Gate 19A aberto.


## Handoff 19A.8f

Ver [5ETOOLS_FUNCTIONAL_CLOSURE_PLAN.md](5ETOOLS_FUNCTIONAL_CLOSURE_PLAN.md). Corpus 8e confirma 29 nomes/30 edges com prefix witness, alias não estabelecido. Plano de fechamento distingue pacotes de linhas, decisões de fonte e contratos por gate; ensaio continua sintético. Próxima 19A.8g: pacotes privados executáveis e decisões explícitas de identidade/escopo. Gate 19A aberto.


## Handoff 19A.8g

Ver [5ETOOLS_FUNCTIONAL_REVIEW_EXECUTION_PACKAGES.md](5ETOOLS_FUNCTIONAL_REVIEW_EXECUTION_PACKAGES.md). Partição integral das fontes ainda sem aprovação em lotes privados com prior e identidade pendente separada; CLI apply-packages. Corpus conjunto 8f/8g wave 2. Próxima 19A.8h: aferir e preparar decisão estreita loot e execução real de atribuição/identidade. Gate 19A aberto.


## Handoff 19A.8g.1

Hotfix de unicidade literal de fontes identityPending no [handoff 19A.8g](5ETOOLS_FUNCTIONAL_REVIEW_EXECUTION_PACKAGES.md). Corpus anterior falhou; repetir wave 2, sem alterar política de aprovação ou escopo. Próxima 19A.8h após checks verdes.


## Handoff 19A.8g.2

Correção da colisão entre declaração válida e seleção literal pendente no [handoff 19A.8g](5ETOOLS_FUNCTIONAL_REVIEW_EXECUTION_PACKAGES.md). Validação por seleção exata, partição disjunta; repetir corpus wave 2. Gate 19A aberto.


## Handoff 19A.8h

Ver [5ETOOLS_FUNCTIONAL_LINKED_LOOT_REVIEW.md](5ETOOLS_FUNCTIONAL_LINKED_LOOT_REVIEW.md). 8f/8g aferidos: 38 pacotes para 1402 fontes aguardando; 124 identidades sem raiz. Worksheet e disposição estreita de lookup loot, sem alias global ou fechamento semântico. Próxima 19A.8i: evidência de referência indireta das identidades e disposição explícita, corpus agrupado. Gate 19A aberto.


## Handoff 19A.8i

Ver [5ETOOLS_FUNCTIONAL_IDENTITY_REFERENCE_REVIEW.md](5ETOOLS_FUNCTIONAL_IDENTITY_REFERENCE_REVIEW.md). Worksheet privado de ocorrências literais/normalizadas em campos, metadata e tags explícitas; retenção não resolve identidade nem exclui. Corpus 8h/8i wave 2. Próxima 19A.8j: aferição, canais estruturados restantes e escopo real. Gate 19A aberto.


## Handoff 19A.8j

Ver [5ETOOLS_FUNCTIONAL_STRUCTURED_IDENTITY_REFERENCES.md](5ETOOLS_FUNCTIONAL_STRUCTURED_IDENTITY_REFERENCES.md). 8h/8i aferidos; referências UID estruturadas e rotas residuais disjuntas, sem inferência de identidade. Próxima 19A.8k: matriz executável de decisão de escopo privada; corpus agrupado. Gate 19A aberto.


## Handoff 19A.8k

Ver [5ETOOLS_FUNCTIONAL_SCOPE_DECISION_MATRIX.md](5ETOOLS_FUNCTIONAL_SCOPE_DECISION_MATRIX.md). Matriz executável privada coordena decisões de identidade e atribuição, preserva escopo original; auditoria agrupada 8j/8k. Próxima 19A.8l: aferir e executar decisões reais privadas, priorizar contratos obrigatórios. Gate 19A aberto.


## Handoff 19A.8l

Ver [5ETOOLS_FUNCTIONAL_CLASS_LINK_CONTRACT.md](5ETOOLS_FUNCTIONAL_CLASS_LINK_CONTRACT.md). 8j/8k aferidos. Validação objetiva de ownership/progressão no readback tipado e bloqueios explícitos de estrutura/era no catálogo; decisão editorial real ainda depende de inputs privados. Próxima 19A.8m: relações restantes; corpus agrupado. Gate 19A aberto.


## Handoff 19A.8m

Ver [5ETOOLS_FUNCTIONAL_REMAINING_LINK_CONTRACT.md](5ETOOLS_FUNCTIONAL_REMAINING_LINK_CONTRACT.md). Validação restante dos edges tipados, bloqueios explícitos e auditoria 8l/8m wave 2. Próxima 19A.8n: corrigir causas concretas e tratar vínculos obrigatórios ausentes. Gate 19A aberto.


## Handoff 19A.8n

Ver [5ETOOLS_FUNCTIONAL_MAIN_VARIANT_LINK_CONTRACT.md](5ETOOLS_FUNCTIONAL_MAIN_VARIANT_LINK_CONTRACT.md). Corpus 8l/8m: todos os 47753 edges explícitos estruturalmente verificados,189 cross-era. Contrato de base das variantes Main por coordenada física, sem inferir endpoint. Próxima 19A.8o: grants cross-owner e auditoria agrupada. Gate 19A aberto.


## Handoff 19A.8o

Ver [5ETOOLS_FUNCTIONAL_CROSS_OWNER_GRANT_CONTRACT.md](5ETOOLS_FUNCTIONAL_CROSS_OWNER_GRANT_CONTRACT.md). Validação de grants cross-owner preserva owners originais e deixa semântica/edição pendentes. Corpus agrupado 8n/8o wave 2. Próxima 19A.8p: aferir e corrigir causas concretas; avançar contratos semânticos/edição. Gate 19A aberto.


## Handoff 19A.8p

Ver [5ETOOLS_FUNCTIONAL_CROSS_OWNER_CONTEXT.md](5ETOOLS_FUNCTIONAL_CROSS_OWNER_CONTEXT.md). Corpus 8n/8o: 3430 variantes Main e835 grants estruturalmente verificados. Avaliação contextual pura de grant, sem autorização. Próxima 19A.8q: política de edição explícita, corpus agrupado. Gate 19A aberto.


## Handoff 19A.8q

Ver [5ETOOLS_FUNCTIONAL_EDITION_REVIEW.md](5ETOOLS_FUNCTIONAL_EDITION_REVIEW.md). Revisão direcional vinculada por ocorrência, consumo contextual cross-owner sem grant, corpus agrupado 8p/8q. Próxima 19A.8r: aferição e contratos de consumo direto. Gate 19A aberto.


## Handoff 19A.8r

Ver [5ETOOLS_FUNCTIONAL_DIRECT_LINK_CONTEXT.md](5ETOOLS_FUNCTIONAL_DIRECT_LINK_CONTEXT.md). Corpus 8p/8q aferido; avaliação de progressão e membership com evidência e edição dos edges de suporte. Próxima 19A.8s: ensaio real de corpus e cobertura Main spell access/edição desconhecida. Gate 19A aberto.


## Handoff 19A.8s

Ver [5ETOOLS_FUNCTIONAL_MAIN_SPELL_LINKS.md](5ETOOLS_FUNCTIONAL_MAIN_SPELL_LINKS.md). Vínculos Main de acesso direto e execução contextual sintética de todos os edges diretos, bloqueio explícito unknownEra. Corpus agrupado 8r/8s. Próxima 19A.8t: causas concretas e evidência de edição. Gate 19A aberto.


## Handoff 19A.8t

Ver [5ETOOLS_FUNCTIONAL_CONDITIONAL_SPELL_ACCESS.md](5ETOOLS_FUNCTIONAL_CONDITIONAL_SPELL_ACCESS.md). Corpus 8r/8s: 49857 edges, 403 declarações condicionais Main. Contrato de acesso definido por publicação preserva condição e exige política explícita. Próxima 19A.8u: opções de grant e auditoria agrupada. Gate 19A aberto.


## Handoff 19A.8u

Ver [5ETOOLS_FUNCTIONAL_FEATURE_GRANT_MARKERS.md](5ETOOLS_FUNCTIONAL_FEATURE_GRANT_MARKERS.md). Wrappers de UID e gainSubclassFeature explícito tratados sem conceder subclasse. Ensaio condicionado e auditoria agrupada 8t/8u. Próxima 19A.8v: aferição, evidência de edição e acessos alternativos. Gate 19A aberto.


## Handoff 19A.8v

Ver [5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_LINKS.md](5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_LINKS.md). Corpus 8t/8u: 50260 edges, 2507 Main list declarations, 20328/20800 contextos satisfeitos sob fixture. Reverse alternative owner links e causas de edição por endpoint. Próxima 19A.8w: evidência forward e corpus agrupado. Gate 19A aberto.


## Handoff 19A.8w

Ver [5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_FORWARD.md](5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_FORWARD.md). Cross-check reverse/forward additionalSpells, diagnostic de grant options por shape seguro. Corpus agrupado 8v/8w. Próxima 19A.8x: aferir e corrigir causas concretas de owner/forward/edição. Gate 19A aberto.


## Handoff 19A.8x

Ver [5ETOOLS_FUNCTIONAL_VARIANT_SPELL_LISTS.md](5ETOOLS_FUNCTIONAL_VARIANT_SPELL_LISTS.md). Listas variantes separadas, política explícita e marco com conteúdo. Próxima 19A.8y: owners ausentes e UID default com evidência. Gate 19A aberto.


## Handoff 19A.8y

Ver [5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_READBACK.md](5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_READBACK.md). Readback físico de owners pendentes e corroboração de defaults estáticos. Corpus agrupado 8x/8y. Próxima 19A.8z: causas físicas e contratos utilizáveis. Gate 19A aberto.


## Handoff 19A.8z

Ver [5ETOOLS_FUNCTIONAL_OPTIONAL_FEATURE_OWNER.md](5ETOOLS_FUNCTIONAL_OPTIONAL_FEATURE_OWNER.md). Correção do índice de optionalfeature por identidade física e wrapper tableDisplayName. Próxima 19A.9a: espécies derivadas e rewards, corpus agrupado. Gate 19A aberto.


## Handoff 19A.9a

Ver [5ETOOLS_FUNCTIONAL_DERIVED_SPELL_OWNERS.md](5ETOOLS_FUNCTIONAL_DERIVED_SPELL_OWNERS.md). Identidade derivada qualificada e rewards/charoptions como referência física. Corpus agrupado 8z/9a. Próxima 19A.9b: contrato contextual de additionalSpells. Gate 19A aberto.


## Handoff 19A.9b

Ver [5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_CONTEXT.md](5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_CONTEXT.md). Contexto adicional explícito por owner, block e nível; sem grants. Próxima 19A.9c: ensaio corpus e seleção/edição. Gate 19A aberto.


## Handoff 19A.9c

Ver [5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_REHEARSAL.md](5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_REHEARSAL.md). Ensaio integral por witness/declaração e negativos para contexto adicional. Corpus agrupado 9b/9c. Próxima 19A.9d: aferir resultados, nível, migração e edição. Gate 19A aberto.


## Handoff 19A.9d

Ver [5ETOOLS_FUNCTIONAL_SPELL_REDIRECT_EVIDENCE.md](5ETOOLS_FUNCTIONAL_SPELL_REDIRECT_EVIDENCE.md). Migração one-step vinculada à tabela física e raw UID, sem redirect efetivo; diagnóstico de nível especial. Próxima 19A.9e: contexto com decisões explícitas de edição/redirect e corpus agrupado. Gate 19A aberto.


## Handoff 19A.9e

Ver [5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_POLICY.md](5ETOOLS_FUNCTIONAL_ALTERNATIVE_SPELL_POLICY.md). Decisões direcionais de edição/redirect por witness e contexto bounded, corpus agrupado 9d/9e. Próxima 19A.9f: aferir e tratar defaults/seletores com evidência. Gate 19A aberto.


## Handoff 19A.9f

Ver [5ETOOLS_FUNCTIONAL_STATIC_DEFAULT_POLICY.md](5ETOOLS_FUNCTIONAL_STATIC_DEFAULT_POLICY.md). Política de default corroborado e redirect exclusivo por declaração. Próxima 19A.9g: escolha literal e nível; corpus agrupado. Gate 19A aberto.


## Handoff 19A.9g

Ver [5ETOOLS_FUNCTIONAL_LITERAL_SPELL_CHOICE.md](5ETOOLS_FUNCTIONAL_LITERAL_SPELL_CHOICE.md). Escolha literal com cardinalidade e inventário de seleção explícitos. Corpus agrupado 9f/9g. Próxima 19A.9h: aferir e tratar seletores/níveis com evidência. Gate 19A aberto.


## Handoff 19A.9h

Ver [5ETOOLS_FUNCTIONAL_BOUNDED_SPELL_SELECTOR.md](5ETOOLS_FUNCTIONAL_BOUNDED_SPELL_SELECTOR.md). Predicados positivos level/school e readback físico; sem expansão de universo ou concessão. Próxima 19A.9i: contexto e cobertura de seletores. Gate 19A aberto.


## Handoff 19A.9i

Ver [5ETOOLS_FUNCTIONAL_SELECTOR_CONTEXT.md](5ETOOLS_FUNCTIONAL_SELECTOR_CONTEXT.md). Grupos de candidatos corroborados e escopo explicitamente revisado; ensaio sintético. Corpus agrupado 9h/9i. Próxima 19A.9j: aferir cobertura e filtros restantes. Gate 19A aberto.


## Handoff 19A.9j

Ver [5ETOOLS_FUNCTIONAL_CLASS_SPELL_SELECTOR.md](5ETOOLS_FUNCTIONAL_CLASS_SPELL_SELECTOR.md). Predicado de classe core por vínculo direto verificado, sem variante/condicional exclusiva. Próxima 19A.9k: condições de cardinalidade/nível com decisão explícita e corpus agrupado. Gate 19A aberto.


## Handoff 19A.9k

Ver [5ETOOLS_FUNCTIONAL_SPELL_CONDITION_REVIEW.md](5ETOOLS_FUNCTIONAL_SPELL_CONDITION_REVIEW.md). Condições especiais de nível e cardinalidade somente por revisão explícita; corpus agrupado 9j/9k. Próxima 19A.9l: consolidar obrigações por consumidor e fronteira de fechamento. Gate 19A aberto.


## Handoff 19A.9l

Ver [5ETOOLS_FUNCTIONAL_MECHANICAL_TABLE_CONTEXT.md](5ETOOLS_FUNCTIONAL_MECHANICAL_TABLE_CONTEXT.md). Fronteira spell access consolidada sem fechamento semântico; consulta determinística de CR/d100 com decisão de edição, sem efeitos. Próxima 19A.10a: expressão bounded de parâmetros de criatura e oracle independente. Gate 19A aberto.


## Handoff 19A.12a–b — reconciliação dos contratos referenciais

Ver [5ETOOLS_FUNCTIONAL_REFERENCE_CONTRACT_RECONCILIATION.md](5ETOOLS_FUNCTIONAL_REFERENCE_CONTRACT_RECONCILIATION.md). Consolidar etapas 10–11 sem atribuir fechamento a consultas sintéticas. Corpus anterior 28310 registros/46251 obrigações (unidades distintas); dos 2574 mechanicalReferencePending, 2112 já têm consumidor de revisão delimitado e 462 ainda não têm contrato correspondente (387 creatureConstruction +75 lootTableContract), sujeito à reconciliação física. Próximo: contratos de construção de criatura e tabelas de loot, depois revisão de semântica/escopo dos contratos parciais e decisões privadas. O gate19A continua bloqueado; não avançar bootstrap por porcentagem de cobertura.

## Handoff 19A.15b — caminho crítico e exposição por partição

Ver [5ETOOLS_FUNCTIONAL_STANDALONE_PARTITION_AUDIT.md](5ETOOLS_FUNCTIONAL_STANDALONE_PARTITION_AUDIT.md). Ainda 19A; sete marcos posteriores, 19 unidades planejadas após 19A (incluindo extensões incrementais), não número de commits. Agrupar as ondas restantes em auditorias por partição no mesmo SHA, avançar por famílias de bloqueios e gates, sem declarar autorização, fechamento ou prontidão a partir de contagens de conversão. Nenhuma alteração no requisito de teste manual após 20B.
