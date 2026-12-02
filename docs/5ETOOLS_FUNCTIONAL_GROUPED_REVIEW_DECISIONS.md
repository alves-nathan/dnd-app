# 19A.6s — composição de grupos e ensaio real das decisões privadas

Base e4c5e4830c457f13e0917bdbdb41544bbcc1ad78. Quality 46887760824 aprovada (188s), fast structural 46887747691 aprovado (86s), duplicado skipped. Sem nova auditoria de corpus na 6r: última 43585 itens, 19533 referências, 132613 homebrewPending, zero validationBlocked; 118 fallback na onda 2, 15 sem binding. Não apresentar números antigos como novo ensaio.

Novo groupedReview no CLI plan: todos os grupos completos de edição conhecida das rotas multiSourceReview, dependencyReview, physicalIdentityReview, com templates por arquivo, fingerprint, membros e dependências observadas. Não inclui identityResolution/editionReview/incompleteFileReview; não infere closure nem aprova fontes. apply-groups reconstroi worksheet e proposal, exige decisão explícita para cada membro, mesmo contrato de apply-waves (revisor/evidência, classificação, edição, membership, sem duplicatas, preserva prior validado). Decisões de membros podem divergir; a aprovação editorial de um arquivo não estabelece dependência ou possibilidade de conversão. Composição compartilhada com ondas. Comando:

```sh
node scripts/5etools/functional-homebrew-review-workflow.js apply-groups MAIN_DIR BREW_DIR CORPUS_JSON SELECTION_JSON PLAN_JSON GROUP_DECISIONS_JSON NEW_SELECTION_JSON
```

Documento schemaVersion dnd-upstream-grouped-review-decisions.v1, proposalFingerprint=plan.groupedReview.fingerprint, batches [{groupId,packageFingerprint,decisions: <edited group.decisionsTemplate>}]. Saída privada exclusiva fora do repo. Recusas devem ser mantidas nos documentos privados originais.

Ensaio pinned: compõe wave 2 classic + wave revised selecionadas com decisões sintéticas prévias, exige igualdade exata de decisões; depois compõe grupos completos já presentes nos controles, exige igualdade exata e usa resultado na única applyReview e única conversão existentes. Log agregado privateComposition sem payload, syntheticOnly. Não exercita CLI filesystem com corpus real, mas usa o mesmo núcleo de composição, applyReview e conversão. Teste integrado multifonte real do fixture e negativos; testes locais não executados. Auditoria direcionada, mantém wave 2. Nenhuma expansão de coorte nem aprovação real.

Próxima 19A.6t: verificar paridade da composição, preparar relatório privado de prontidão/pendências de identidade e decisões cumulativas e definir estratégia para fechar gates 19A/19B sem confundir fonte selecionada, revisão, preservação e mecânica. Gate 19A aberto; sem ativação, merge main, emulador ou payload público.
