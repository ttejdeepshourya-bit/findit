import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { fetchBrowseItems, type BrowseEntry } from '../lib/api';
import { ItemThumbnail } from './ItemThumbnail';
import { ITEM_CATEGORIES } from '../types/domain';
import type { AppRoute } from './Navbar';

interface BrowseCatalogProps {
  onNavigate: (route: AppRoute) => void;
}

export function BrowseCatalog({ onNavigate }: BrowseCatalogProps) {
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [category, setCategory] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [locationQuery, setLocationQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState<BrowseEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<BrowseEntry | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchBrowseItems({
      type: typeFilter,
      category,
      location: locationQuery,
      status: statusFilter,
      q: debouncedQuery,
      dateFrom,
      page,
      limit: 9,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
        setTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load catalog.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [typeFilter, category, locationQuery, statusFilter, debouncedQuery, dateFrom, page]);

  const resetFilters = () => {
    setTypeFilter('all');
    setCategory('All');
    setStatusFilter('all');
    setLocationQuery('');
    setDateFrom('');
    setSearchInput('');
    setPage(1);
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-blue-700 mb-1">Public Catalog</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Browse Lost &amp; Found Reports
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Private ownership clues, wallet contents, and storage desk numbers are concealed for security.
          </p>
        </div>
        <p className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
          {total} {total === 1 ? 'report' : 'reports'} matching filters
        </p>
      </div>

      {/* Filter Bar */}
      <div className="mt-6 bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          {/* Segmented Report Type Filter */}
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg self-start">
            {(['all', 'lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTypeFilter(t);
                  setPage(1);
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'all' ? 'All Reports' : t === 'lost' ? 'Lost Items' : 'Found Items'}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <label htmlFor="catalog-search" className="sr-only">
              Search by item name, brand, color, or description
            </label>
            <input
              id="catalog-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search item name, brand, color, or keywords..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label htmlFor="filter-category" className="block text-xs font-medium text-slate-600 mb-1">
              Category
            </label>
            <select
              id="filter-category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="All">All Categories</option>
              {ITEM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-location" className="block text-xs font-medium text-slate-600 mb-1">
              Location
            </label>
            <input
              id="filter-location"
              type="text"
              value={locationQuery}
              onChange={(e) => {
                setLocationQuery(e.target.value);
                setPage(1);
              }}
              placeholder="e.g. Science Library"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="filter-date" className="block text-xs font-medium text-slate-600 mb-1">
              Reported On / After
            </label>
            <input
              id="filter-date"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="filter-status" className="block text-xs font-medium text-slate-600 mb-1">
              Report Status
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="matched">Matched</option>
              <option value="in_verification">In Verification</option>
              <option value="recovered">Recovered</option>
            </select>
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {error && (
        <div className="mt-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="bg-white rounded-xl border border-slate-200 overflow-hidden animate-pulse">
              <div className="aspect-[4/3] bg-slate-200" />
              <div className="p-5 space-y-3">
                <div className="h-4 bg-slate-200 rounded w-3/4" />
                <div className="h-3 bg-slate-100 rounded w-1/2" />
                <div className="h-3 bg-slate-100 rounded w-full" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-8 bg-white rounded-xl border border-slate-200 p-12 text-center">
          <h2 className="font-display text-lg font-semibold text-slate-900">No matching reports found</h2>
          <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
            Try clearing one of your filters or submit a new lost or found report so our AI matching agent can scan continuously.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={resetFilters}
              className="px-4 py-2 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-lost')}
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              Report Lost Item
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((entry) => {
              const isLost = entry.itemType === 'lost';
              const item = entry.item;
              const img = isLost ? entry.item.imageUrl : entry.item.imageUrls[0] ?? null;
              const loc = isLost ? entry.item.lastSeenLocation : entry.item.foundLocation;
              const dateVal = isLost ? entry.item.lastSeenAt : entry.item.foundAt;

              return (
                <article
                  key={`${entry.itemType}-${item.id}`}
                  className="group bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <ItemThumbnail src={img} alt={item.title} category={item.category} />
                    <div className="p-5">
                      <p className="text-xs text-slate-500">
                        <span className={isLost ? 'font-semibold text-amber-700' : 'font-semibold text-blue-700'}>
                          {isLost ? 'Lost Report' : 'Found Report'}
                        </span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{item.category}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span className="capitalize">{item.status.replace('_', ' ')}</span>
                        {item.isDemo && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>Demo Data</span>
                          </>
                        )}
                      </p>
                      <h2 className="mt-2 font-display text-base font-semibold text-slate-900 line-clamp-1">
                        {item.title}
                      </h2>
                      <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">{item.description}</p>
                      <p className="mt-3 text-xs text-slate-500 tabular-nums">
                        {loc} · {new Date(dateVal).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                  <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                    <span className="text-xs text-slate-500 truncate max-w-[60%]">
                      {item.brand || 'Unbranded'} · {item.color || 'Unspecified'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelected(entry)}
                      className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
                    >
                      Inspect Details
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-slate-200 pt-6">
              <p className="text-xs text-slate-500 tabular-nums">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-modal-title"
        >
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="detail-modal-title" className="font-display text-base font-bold text-slate-900">
                {selected.item.title}
              </h2>
              <button
                type="button"
                aria-label="Close item details"
                onClick={() => setSelected(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <ItemThumbnail
                src={
                  selected.itemType === 'lost'
                    ? selected.item.imageUrl
                    : selected.item.imageUrls[0] ?? null
                }
                alt={selected.item.title}
                category={selected.item.category}
              />
              <div className="text-xs text-slate-500">
                <span>{selected.itemType === 'lost' ? 'Lost Item' : 'Found Item'}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{selected.item.category}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="capitalize">{selected.item.status.replace('_', ' ')}</span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">{selected.item.description}</p>
              <dl className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <dt className="text-slate-500">Brand</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selected.item.brand || 'Unspecified'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Color</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{selected.item.color || 'Unspecified'}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">
                    {selected.itemType === 'lost' ? 'Last Seen Location' : 'Found Location'}
                  </dt>
                  <dd className="font-medium text-slate-900 mt-0.5">
                    {selected.itemType === 'lost'
                      ? selected.item.lastSeenLocation
                      : selected.item.foundLocation}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Timestamp</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 tabular-nums">
                    {new Date(
                      selected.itemType === 'lost'
                        ? selected.item.lastSeenAt
                        : selected.item.foundAt,
                    ).toLocaleString()}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-slate-500">
                Private verification clues are protected on the server. To claim a matching item, submit a corresponding report or check your Dashboard matches.
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = selected.itemType === 'found' ? 'report-lost' : 'report-found';
                    setSelected(null);
                    onNavigate(next);
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {selected.itemType === 'found' ? 'Report This Lost' : 'Report Matching Found'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
