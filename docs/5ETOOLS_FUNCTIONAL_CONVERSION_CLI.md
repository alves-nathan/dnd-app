# 19A.2a — CLI consolidado de conversão privada

Base 87529358d4bea7cf15686f3f98e7b58af08f7a51, Quality 46152766006 e fast 46152761404 aprovados. Branch feature/5etools-integration. Novo functional-convert.js executa os oito conversores Main reais, junta cada saída por namespace/path/kind/index/blob/commit/source e verifica seleção de input. Filtra sem mutar os packs originais, bloqueia duplicatas e valida o conjunto selecionado e cada pack com stageImportV3 (mesmo validador do app), sem recorrer a entidades do catálogo ativo. Se validação falhar, nenhum pack é exportado. Manifesto privado determinístico contém mapeamento input → outputs (1:N), estados para seleção/exclusão/pendência/diagnóstico, checksums de bytes e commit. Não declara completude; algumas falhas de variante não têm diagnóstico por coordenada nos conversores antigos e serão tratadas na expansão. Dependências de semântica e variantes base ainda exigem fechamento. Homebrew/consultas são explicitamente pendentes, não descartadas. O leitor verifica insumos selecionados, conversores atuais ainda processam snapshot Main inteiro para resolver copies. Performance e reutilização de contexto devem ser melhoradas em 19A/19F. Nenhum payload commitado.

Uso local Windows: npm ci, HEAD limpo e corpus regenerado no mesmo commit, selection JSON gerado via functional-scope.js. Executar:
```powershell
node scripts/5etools/functional-convert.js C:\private\5etools-main C:\private\5etools-homebrew C:\private\functional-corpus.json C:\private\scope.json C:\private\review-packs
```
Diretório novo fora do repo, pai existente. Lê commits fixados; valida staging via TS local (typescript instalado). Escreve packs com nomes SHA256 e manifesto por último; saída exclusiva, código 2 significa revisão incompleta mesmo com packs válidos, 1 falha. Não usar como bootstrap final. Permissões POSIX 0700/0600 quando suportadas; Windows depende ACL privada do proprietário. Não importar payloads no Git. Testes sintéticos exercitam validador real, seleção, bloqueio de export, proveniência/duplicata, determinismo e escrita exclusiva. CI pendente; não rodado localmente, auditoria real será no fim do tema. Próximo 19A.2b: expandir conversores Main além das listas piloto, começar por spells/creatures e política de fonte/edição explícita; depois equipamentos, classes, origens e features, e coleções consultáveis/suporte, Homebrew A3, updates A4/A5. Não avançar para 19B sem fechar corpus e lacunas do 19A, ou alterar roadmap explicitamente para intercalar dependências técnicas. Main intocada, bootstrap completo obrigatório, DRM/publicação fora do escopo.


## Aprovação local de Homebrew

Após selecionar fontes, siga o fluxo PowerShell em [5ETOOLS_FUNCTIONAL_HOMEBREW_LOCAL_REVIEW.md](5ETOOLS_FUNCTIONAL_HOMEBREW_LOCAL_REVIEW.md). O worksheet não é aprovação; somente decisões explicitamente revisadas entram em approved-selection.json. Todos os arquivos permanecem fora do repositório.


## Readback independente e relatório de pendências

Após a conversão, executar o comando em [5ETOOLS_FUNCTIONAL_PRIVATE_READBACK.md](5ETOOLS_FUNCTIONAL_PRIVATE_READBACK.md). O verificador não instala, não ativa e não concede aprovação; relatório privado permite priorizar por fonte/owner/código e confirmar a integridade estrutural do catálogo de revisão.


## Disposição de evidência auxiliar

O fluxo local documentado em [5ETOOLS_FUNCTIONAL_AUXILIARY_DISPOSITION.md](5ETOOLS_FUNCTIONAL_AUXILIARY_DISPOSITION.md) gera worksheet e decisões privadas após readback. Decisões não excluem registros nem concedem autorização de ativação.


## Contrato inicial do catálogo (não executável)

Após readback e opcionalmente disposição auxiliar, executar o comando de [5ETOOLS_FUNCTIONAL_INITIAL_CATALOG_CONTRACT.md](5ETOOLS_FUNCTIONAL_INITIAL_CATALOG_CONTRACT.md). Exit 2 indica revisão bloqueada; não é um artefato instalável.
