# 19A.7g — inventário privado do residual de atribuição

Base 5dc045191b1c492d68eafc335340f4704711e50d. Quality 46996901596 e structural audit 46996891264 aprovados; duplicado 46996901562 skipped. Última aferição integral 19A.7e: 5722/5778 classificados, 56 residuais (Main 3, Brew 53), 43585 itens,19564 refs,132613 homebrewPending, zero validationBlocked. 7f adicionou regras Main e URI schema Brew; impacto real ainda não aferido.

Novo buildAttributionEvidenceAndResidual produz evidence compatível e residualReview selado no mesmo readback. Registros exclusivamente não classificados, com coordenada/blob/hash, lane, valor bruto, contexto e vizinhos do worksheet (não inferem ownership); ações informativas keepPending/inspectStructure/seekAttributionEvidence, decisão nula, flags false. Denominador e unicidade verificados. Saída CLI prepare-residual usa privateOutput exclusivo fora do repositório, sem overwrite e sem imprimir payload; CI publica somente agregados fixos. Nenhuma mudança de classificação, seleção, conversão, aprovação ou ativação.

Uso: node scripts/5etools/functional-neutral-support-disposition.js prepare-residual MAIN_DIR BREW_DIR DRAFT_JSON SELECTION_JSON REVIEW_DIR OUTPUT_JSON
Requer snapshots fixados, HEAD correspondente ao draft, working tree rastreada limpa, review directory verificado, diretório de saída existente fora do repo. Arquivo contém conteúdo privado; não publicar/commitar. Teste de projeção exata, fingerprint, não vazamento, determinismo e rejeição de alteração raw. Auditoria direcionada wave 2 afere 7f/7g conjuntamente.

Próxima 19A.7h: ler resumo real, examinar suportes ainda não demonstrados, estabelecer disposição explícita ou bloqueio justificado; nenhuma aprovação presumida. Sem execução local de testes ou exportação privada real neste chat. Gate 19A aberto; sem merge main, emulador ou payload público.
