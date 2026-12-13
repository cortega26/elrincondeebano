const DEFAULT_PAGE_SIZE = 24;

export function hydrateCatalogSearchFromQuery({
  searchInput,
  locationHref,
  paramName,
  maxLength = 100,
} = {}) {
  if (!searchInput || typeof searchInput.value !== 'string' || !paramName) {
    return '';
  }

  try {
    const url = new URL(locationHref || globalThis.location?.href || 'http://localhost/');
    const query = String(url.searchParams.get(paramName) || '')
      .trim()
      .slice(0, maxLength);
    searchInput.value = query;
    return query;
  } catch {
    searchInput.value = '';
    return '';
  }
}

/**
 * Ranking de búsqueda por relevancia (operador 2026-12-13: «gato» debe
 * mostrar antes lo de gatos que Gatorade). Antes el match era substring
 * puro y el orden, el del catálogo: «gato» matcheaba Gatorade por
 * prefijo y Felix (order alto) quedaba al final.
 *
 * Score por token, sumado entre campos (nombre 30, descripción 20,
 * categoría 10): palabra exacta > variante plural (gato≈gatos) >
 * prefijo de palabra (≥3 chars) > substring. Ej.: «gato» contra Felix
 * = plural en nombre+descripción; contra Gatorade = prefijo en nombre.
 */
const SEARCH_FIELD_WEIGHTS = { name: 30, description: 20, category: 10 };

/**
 * Sinónimos de intención → categoría: quien busca «gato» quiere artículos
 * para gatos, no un vino de línea «Gato» ni Gatorade por prefijo. El boost
 * va solo al campo categoría, así un match exacto en nombre (vino) no
 * supera a un match plural + categoría correcta (Felix: 28,5 + 10).
 */
const CATEGORY_SYNONYMS = {
  gato: ['mascota', 'mascotas'],
  gatos: ['mascota', 'mascotas'],
  perro: ['mascota', 'mascotas'],
  perros: ['mascota', 'mascotas'],
};

export function tokenizeSearchWords(normalizedText) {
  return String(normalizedText || '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function isPluralVariant(token, word) {
  return (
    word === `${token}s` || word === `${token}es` || token === `${word}s` || token === `${word}es`
  );
}

function scoreTokenAgainstWords(token, words, weight, allowWeakMatches = true) {
  let best = 0;
  for (const word of words) {
    if (word === token) best = Math.max(best, weight);
    else if (isPluralVariant(token, word)) best = Math.max(best, weight * 0.95);
    else if (!allowWeakMatches) continue;
    else if (token.length >= 3 && word.startsWith(token)) best = Math.max(best, weight * 0.6);
    else if (word.includes(token)) best = Math.max(best, weight * 0.3);
  }
  return best;
}

/**
 * Una consulta es «palabra completa conocida» si el corpus contiene el
 * token tal cual o su plural (gato/gatos). En ese caso no se aceptan
 * matches débiles (prefijo/substring): «gato» no debe matchear
 * Gatorade, pero «gat» (escritura parcial) sí sigue funcionando.
 */
export function isKnownCompleteToken(token, corpusWords) {
  for (const word of corpusWords) {
    if (word === token || isPluralVariant(token, word)) return true;
  }
  return false;
}

/**
 * Score total de un producto para la consulta (0 = no coincide).
 * Todos los tokens deben coincidir en algún campo.
 */
export function scoreKeywordMatch(fields, tokens, options = {}) {
  if (!tokens.length) return 0;
  const knownCompleteTokens = options.knownCompleteTokens || new Set();
  let total = 0;
  for (const token of tokens) {
    const allowWeakMatches = !knownCompleteTokens.has(token);
    const categorySynonyms = CATEGORY_SYNONYMS[token] || [];
    const synonymScore = categorySynonyms.some((synonym) => fields.categoryWords.includes(synonym))
      ? SEARCH_FIELD_WEIGHTS.category
      : 0;
    const tokenScore =
      scoreTokenAgainstWords(token, fields.nameWords, SEARCH_FIELD_WEIGHTS.name, allowWeakMatches) +
      scoreTokenAgainstWords(
        token,
        fields.descriptionWords,
        SEARCH_FIELD_WEIGHTS.description,
        allowWeakMatches
      ) +
      scoreTokenAgainstWords(
        token,
        fields.categoryWords,
        SEARCH_FIELD_WEIGHTS.category,
        allowWeakMatches
      ) +
      synonymScore;
    if (tokenScore === 0) return 0;
    total += tokenScore;
  }
  return total;
}

export function createCatalogViewController({
  container,
  sortSelect,
  searchInput,
  clearButton,
  discountCheckbox,
  loadMoreButton,
  resultsStatus,
  emptyState,
  sentinel,
  normalizeSearchText,
  parseNumber,
  pageSize = DEFAULT_PAGE_SIZE,
  intersectionObserverFactory,
  onViewUpdated,
} = {}) {
  let visibleLimit = pageSize;
  let matchedCount = 0;
  let observer = null;

  const observerFactory =
    intersectionObserverFactory ||
    (typeof globalThis.IntersectionObserver === 'function'
      ? (callback, options) => new globalThis.IntersectionObserver(callback, options)
      : null);

  function disconnectObserver() {
    observer?.disconnect();
    observer = null;
  }

  function updateView() {
    if (!(container instanceof HTMLElement)) {
      return { matchedCount, visibleLimit };
    }

    const products = Array.from(container.querySelectorAll('.producto'));
    const sortValue = sortSelect?.value || 'original';
    const keyword = normalizeSearchText(searchInput?.value || '');
    const discountOnly = !!discountCheckbox?.checked;

    // Plan 120: precompute the sort/search keys ONCE per updateView —
    // never inside the comparator (O(n log n) string work per keystroke).
    // Plan 149: hoist name normalization so it's computed once and reused in
    // searchText (was two normalizeSearchText per product).
    const keyed = products.map((item) => {
      const normalizedName = normalizeSearchText(item.dataset.productName || '');
      return {
        item,
        order: parseNumber(item.dataset.productOrder, 0),
        name: normalizedName,
        price: parseNumber(item.dataset.productFinalPrice, 0),
        nameWords: tokenizeSearchWords(normalizedName),
        descriptionWords: tokenizeSearchWords(
          normalizeSearchText(item.dataset.productDescription || '')
        ),
        categoryWords: tokenizeSearchWords(normalizeSearchText(item.dataset.productCategory || '')),
        searchText: item.dataset.productSearchText
          ? normalizeSearchText(item.dataset.productSearchText)
          : [
              normalizedName,
              normalizeSearchText(item.dataset.productDescription || ''),
              normalizeSearchText(item.dataset.productCategory || ''),
            ]
              .join(' ')
              .trim(),
      };
    });

    const sortedProducts = keyed
      .sort((a, b) => {
        switch (sortValue) {
          case 'name-asc':
            return a.name.localeCompare(b.name, 'es');
          case 'name-desc':
            return b.name.localeCompare(a.name, 'es');
          case 'price-asc':
            return a.price - b.price;
          case 'price-desc':
            return b.price - a.price;
          default:
            return a.order - b.order;
        }
      })
      .map((k) => k.item);

    const needsReorder = sortedProducts.some((item, index) => products[index] !== item);
    if (needsReorder) {
      const reorderFragment = document.createDocumentFragment();
      sortedProducts.forEach((item) => reorderFragment.appendChild(item));
      container.appendChild(reorderFragment);
    }

    const queryTokens = tokenizeSearchWords(keyword);
    // Vocabulario del corpus visible: si el token ya es una palabra
    // completa conocida (o su plural), se le cortan prefijo/substring
    // para que «gato» no matchee Gatorade (ver isKnownCompleteToken).
    const corpusWords = new Set(
      keyed.flatMap((k) => [...k.nameWords, ...k.descriptionWords, ...k.categoryWords])
    );
    const knownCompleteTokens = new Set(
      queryTokens.filter((token) => isKnownCompleteToken(token, corpusWords))
    );
    const scoreByItem = new Map();
    const matchingProducts = [];
    keyed.forEach((k) => {
      const hasDiscount = parseNumber(k.item.dataset.productDiscount, 0) > 0;
      const score = queryTokens.length
        ? scoreKeywordMatch(k, queryTokens, { knownCompleteTokens })
        : 0;
      scoreByItem.set(k.item, score);
      const keywordMatch = !keyword || score > 0;
      const discountMatch = !discountOnly || hasDiscount;
      if (keywordMatch && discountMatch) {
        matchingProducts.push(k.item);
      }
    });

    // Relevancia primero solo con el orden por defecto: si el usuario
    // eligió un orden explícito (precio/nombre), se respeta ese criterio.
    // El DOM solo se reordena si cambia el orden relativo de los que
    // coinciden (los ocultos no afectan el orden visible).
    let rankedMatching = matchingProducts;
    if (queryTokens.length && sortValue === 'original') {
      rankedMatching = [...matchingProducts].sort(
        (a, b) => scoreByItem.get(b) - scoreByItem.get(a)
      );
      const relativeOrderChanged = sortedProducts
        .filter((item) => rankedMatching.includes(item))
        .some((item, index) => item !== rankedMatching[index]);
      if (relativeOrderChanged) {
        const rankedSet = new Set(rankedMatching);
        const finalOrder = [
          ...rankedMatching,
          ...sortedProducts.filter((item) => !rankedSet.has(item)),
        ];
        const rankFragment = document.createDocumentFragment();
        finalOrder.forEach((item) => rankFragment.appendChild(item));
        container.appendChild(rankFragment);
      }
    }

    matchedCount = rankedMatching.length;
    const matchingSet = new Set(rankedMatching);

    rankedMatching.forEach((item, index) => {
      item.classList.toggle('is-hidden', index >= visibleLimit);
    });

    sortedProducts.forEach((item) => {
      if (!matchingSet.has(item)) {
        item.classList.add('is-hidden');
      }
    });

    container.setAttribute('data-total-products', String(matchedCount));

    if (resultsStatus instanceof HTMLElement) {
      const parts = [`${matchedCount} producto${matchedCount === 1 ? '' : 's'}`];
      if (keyword) {
        parts.push(`para "${searchInput?.value?.trim() || ''}"`);
      }
      if (discountOnly) {
        parts.push('en oferta');
      }
      resultsStatus.textContent = `Mostrando ${parts.join(' ')}`;
    }

    if (clearButton instanceof HTMLButtonElement) {
      clearButton.disabled = !keyword && !discountOnly && sortValue === 'original';
    }

    if (emptyState instanceof HTMLElement) {
      emptyState.classList.toggle('d-none', matchedCount > 0);
    }

    if (loadMoreButton instanceof HTMLElement) {
      const hasMore = matchedCount > visibleLimit;
      const remaining = Math.max(matchedCount - visibleLimit, 0);
      loadMoreButton.classList.toggle('d-none', !hasMore);
      loadMoreButton.textContent = hasMore
        ? `Cargar más productos (${remaining} restantes)`
        : 'Cargar más productos';
    }

    onViewUpdated?.();
    return { matchedCount, visibleLimit };
  }

  function resetVisibleLimit() {
    visibleLimit = pageSize;
  }

  function loadMore() {
    if (visibleLimit >= matchedCount) {
      return false;
    }

    visibleLimit = Math.min(visibleLimit + pageSize, matchedCount);
    updateView();
    return true;
  }

  function setupPagination() {
    if (!(sentinel instanceof HTMLElement) || typeof observerFactory !== 'function') {
      return null;
    }

    disconnectObserver();
    observer = observerFactory(
      (entries) => {
        const inView = entries.some((entry) => entry.isIntersecting);
        if (inView) {
          loadMore();
        }
      },
      { rootMargin: '-64px 0px 240px 0px' }
    );
    observer.observe(sentinel);
    return observer;
  }

  function disconnect() {
    disconnectObserver();
  }

  return {
    updateView,
    resetVisibleLimit,
    loadMore,
    setupPagination,
    disconnect,
    getState() {
      return { matchedCount, visibleLimit };
    },
  };
}
