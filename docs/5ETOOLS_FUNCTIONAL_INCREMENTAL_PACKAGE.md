# 19A.5d — pacote incremental de review materializado

Base 1132982c2fb09fd4d33332bb37514180ddbfd5f4; Quality 46450252194 e audit 46450238172 aprovados, duplicado 46450252325 skipped. Audit 580s. 68 fontes sintéticas (+12), 18906 itens (+642), 16024 referências (+135), 0 validationBlocked, 131 identidades pendentes. Coorte de fechamento: 7 fontes/6 arquivos/413 raízes 2014 e 5 fontes/5 arquivos/452 raízes 2024. 108 consumidores sem fechamento ou cíclicos, 61 acima do orçamento. Fingerprint 5cd204d937a203c31742c964f167d770ae293b2fe2212d4ccb611e5cee57963c.

Novo CLI functional-incremental-package.js:

```
node scripts/5etools/functional-incremental-package.js create OLD_PLAN OLD_REVIEW NEW_PLAN NEW_REVIEW OUT_UPDATE
node scripts/5etools/functional-incremental-package.js apply OLD_PLAN OLD_REVIEW NEW_PLAN UPDATE OUT_REVIEW
```

Planos privados do readback (campo inputPlan, extrair objeto antes de usar CLI). Valida ambos builds na criação, gera contrato com deltaFingerprint, hashes, remoções, reutilização por bytes idênticos, payload de arquivos alterados/novos e manifest alvo exato. Aplicação verifica base, recompõe contrato, rejeita arquivos inesperados e hashes divergentes, escreve diretório novo exclusivo fora do repo/inputs e realiza readback final. Manifesto escrito após packs; limpeza em falha normal. Origem e catálogo ativo intocados. Não reutiliza conteúdo via hard links; cópia privada; nenhuma assinatura ou autenticação, nem fechamento semântico/identidade migrada, nem atualização DB. Reference packs podem mudar só por binding do novo plano, portanto não promete compressão ótima. Teste de reconstrução byte a byte, reutilização, remoção, tamper, exclusividade e limpeza. Suite local não executada. Quality/fast neste commit, sem corpus integral.

Próxima 19A.5e: integrar impacto tipado/raw ao contrato e validar aplicação incremental em ensaio de dois builds; otherSources e demais identidades seguem pendentes. Gate 19A aberto; sem merge main, emulador, DRM ou payload público.
