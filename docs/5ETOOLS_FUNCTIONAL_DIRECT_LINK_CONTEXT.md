# 19A.8r — consumo contextual de vínculos diretos

Base 2648d83183e29482830a01f12d3f17c38f741b4f. Quality 47326675909 e corpus 47326664181 aprovados, duplicado 47326675814 skipped. Fingerprint f3455ce603fd3db28dbae0dfb5ae7c0103a129207504a0390ec24e68b1b3198a. 43585 itens/19564 refs, 47753 edges tipados e835 grants cross-owner; 47770 relações sameEra,818 review (189 mixed classOwner,629 unknown incluindo41 grants). 189 allowedContext apenas sintéticos; zero aprovação real. Sem regressão estrutural.

functional-direct-link-context.js: associa testemunho direto de progressionFeature (featureGrantReferences, literal/condicional/duplicado, nível, receptor) e spellClass (classe e nível observado da magia). Evaluator usa relatório tipado selado, edgeId/edgeFingerprint exatos, inventário explícito de instâncias; exige progressão + featureGrant + classOwner e, para subclasses, subclassOwner + classOwner do receptor. Cada edge de suporte verifica estrutura e edição, com decisão direcional individual opcional revalidada pelo avaliador de 8q. Nenhuma autorização por nome/alias. A lista de magias avalia apenas membership, não nível de slots, preparação, disponibilidade ou cast. Grant condicionado e testemunho faltante continuam indeterminados. Testes de nível, membership, inventário incompleto, duplicata e edição desconhecida. Não modifica character, efeitos ou catálogo.

CLI privado:
```sh
node scripts/5etools/functional-review-readback.js MAIN BREW CORPUS SELECTION REVIEW_DIR NEW_SIDECAR - --direct-context REQUEST_JSON
```
Request schemaVersion dnd-upstream-direct-link-context-request.v1, reportFingerprint, rulesEra, classInventoryComplete, classInstances [{instanceId,classId,rulesEra,level,subclassId?}], links [{edgeId,edgeFingerprint,instanceId}], editionDecisions opcional. edgeId=JSON.stringify(['typedEdge',fromId,relation,path,targetId]), edgeFingerprint=digest(edge). Usar relatório reconstruído e paths privados novos.

Fast/Quality nesta etapa, testes locais não executados. Próxima 19A.8s: executar ensaio do consumidor sobre corpus inteiro, tratar edição desconhecida e cobertura de acesso Main ainda não tipado; auditoria agrupada 8r/8s. Nenhum blocker removido por contexto hipotético; decisões reais pendentes. Gate 19A aberto; 19B não autorizado. Sem merge main, ativação ou payload público.
