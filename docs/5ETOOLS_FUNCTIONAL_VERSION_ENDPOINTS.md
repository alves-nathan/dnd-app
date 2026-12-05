# 19A.4h — identidades de versões emitidas

Base fb36898aa912e11597c0ee91a4e4bf6d791dc156; Quality 46305028627 e ensaio 46305021828 aprovados, duplicado 46305028572 skipped. Fingerprint 88fb322680c20c50fe2f783042f74596289f6cf3610aa3d6dfd0040f7ffaed4e. 16492 itens, 15721 referências, 846 arquivos, 418 versões incluídas e emitidas, 173 auxiliares sem classificação, zero conversionPending/validationBlocked. Raw 58477 observações: 11659 resolvedIdentity, 28509 defaultIdentityCandidate, 9894 resolvedReferenceIdentity, 3952 defaultReferenceIdentityCandidate; targetNotEmitted 85 (-13846), 492 missingSelectedRootIdentity, 121 ambiguousIdentity. Endpoints de referência 3112.

Índice funcional usa chave da versão, não chave-pai, apenas após revalidar autorização de container/implementation/source/spec, proveniência, fingerprint da saída e vínculo de ledger com verifyVersionOutput. Raízes sem identidade válida deixam versões pendentes; não usar fallback. Versões não emitidas continuam fora do índice e colisões continuam ambíguas. Histórico sem opt-in inalterado. Contagens separadas de endpoints e resolução de versões; sem promoção semântica. Teste sintético de identidade pai/versão e ledger adulterado. Suite local não executada.

Próxima 19A.4i: medir resolução/ambiguidades restantes, identificar residual com evidência de coleções e iniciar comparação incremental de manifestos/snapshots. Gate 19A aberto, reprodução real/full no fechamento, sem ativação, emulador, merge main, DRM ou payload upstream.

## Correção 19A.4h.1

Quality 46306468430 falhou no typecheck TS2352: o tipo inferido da fixture não declarava _versions. Declarado explicitamente o tipo do registro sintético com _versions opcional, removido o cast. Nenhuma alteração na implementação ou redução das validações. Suite local não executada.

Ensaio direcionado 46306463713 aprovado: 418 versões emitidas, 408 endpoints indexados, 10 pendentes de identidade-pai; nenhum link raw efetivamente apontou para uma versão emitida nesse corpus. 121 ambiguidades anteriores eliminadas (49 resolvedIdentity e 72 defaultIdentityCandidate adicionais). 85 targetNotEmitted e 492 missingSelectedRootIdentity permanecem. 58477 observações raw e 3112 endpoints de referência. Fingerprint f7a9543a1efcf685c18f6bc95c90e49577e95b84f56625d1bbf8283c07554efe. Próxima 19A.4i após Quality e fast verdes; não repetir ensaio integral apenas por correção de fixture.
