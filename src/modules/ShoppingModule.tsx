import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Package,
  Plus,
  Printer,
  Share2,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import {
  SHOPPING_CATEGORIES,
  ComputedShoppingEntry,
  computeShoppingList,
  exportShoppingListPDF,
  formatWeekFullSpan,
  formatWeekLabel,
  getISOWeekKey,
  getTodayKey,
  getWeekRelativeLabel,
  shiftWeekKey,
} from '../lib/healthUtils';
import { INITIAL_WEEKLY_MENU_DAYS } from '../data/initialClinicalData';
import { PantryItem, ShoppingCategory, WeeklyMenu } from '../types/health';
import { ConfirmDialog } from '../components/ConfirmDialog';

export const ShoppingModule: React.FC = () => {
  const {
    profile,
    weeklyMenus,
    saveWeeklyMenu,
    pantry,
    shoppingItems,
    saveShoppingItem,
    deleteShoppingItem,
    savePantryItem,
    deletePantryItem,
    selectedWeekKey,
    setSelectedWeekKey,
  } = useHealth();

  const [tab, setTab] = useState<'lista' | 'despensa'>('lista');
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [weekMenuNotice, setWeekMenuNotice] = useState('');

  // Manual shopping item form
  const [showAddShop, setShowAddShop] = useState(false);
  const [shopName, setShopName] = useState('');
  const [shopCategory, setShopCategory] = useState<ShoppingCategory>('Verduras');
  const [shopQty, setShopQty] = useState('1');
  const [shopUnit, setShopUnit] = useState('pieza');
  const [shopEstPrice, setShopEstPrice] = useState('25');

  // Pantry item form
  const [showAddPantry, setShowAddPantry] = useState(false);
  const [editingPantryId, setEditingPantryId] = useState<string | null>(null);
  const [pName, setPName] = useState('');
  const [pCategory, setPCategory] = useState<ShoppingCategory>('Verduras');
  const [pQty, setPQty] = useState('1');
  const [pUnit, setPUnit] = useState('pieza');
  const [pPurchaseDate, setPPurchaseDate] = useState(getTodayKey());
  const [pExpiryDate, setPExpiryDate] = useState('');
  const [pLocation, setPLocation] = useState<PantryItem['location']>('Refrigerador');

  const [deleteConfirm, setDeleteConfirm] = useState<{ kind: 'shop' | 'pantry'; id: string; name: string } | null>(null);

  const savedMenuForWeek = useMemo(
    () => weeklyMenus.find((m) => m.weekKey === selectedWeekKey),
    [weeklyMenus, selectedWeekKey]
  );

  const activeMenu: WeeklyMenu = useMemo(() => {
    if (savedMenuForWeek) return savedMenuForWeek;
    return {
      id: selectedWeekKey,
      userId: profile?.userId || '',
      weekKey: selectedWeekKey,
      label: formatWeekLabel(selectedWeekKey),
      isFavorite: false,
      days: structuredClone(INITIAL_WEEKLY_MENU_DAYS),
    };
  }, [savedMenuForWeek, selectedWeekKey, profile?.userId]);

  const computedList = useMemo(
    () => computeShoppingList(activeMenu, pantry, shoppingItems, selectedWeekKey),
    [activeMenu, pantry, shoppingItems, selectedWeekKey]
  );

  const currentWeekKey = getISOWeekKey();
  const nextWeekKey = shiftWeekKey(currentWeekKey, 1);

  const handleCopyCurrentMenuToWeek = async () => {
    const source =
      weeklyMenus.find((m) => m.weekKey === currentWeekKey) ||
      weeklyMenus.find((m) => m.weekKey === shiftWeekKey(selectedWeekKey, -1));
    const daysToSave = structuredClone(source ? source.days : INITIAL_WEEKLY_MENU_DAYS);
    for (const day of Object.values(daysToSave)) {
      day.desayuno.prepared = false;
      day.desayuno.consumed = false;
      day.comida.prepared = false;
      day.comida.consumed = false;
      day.cena.prepared = false;
      day.cena.consumed = false;
    }
    await saveWeeklyMenu({
      weekKey: selectedWeekKey,
      label: formatWeekLabel(selectedWeekKey),
      isFavorite: false,
      days: daysToSave,
    });
    setWeekMenuNotice(`Menú guardado para ${formatWeekLabel(selectedWeekKey)}. Ya puedes ajustarlo en Menú semanal si lo deseas.`);
    setTimeout(() => setWeekMenuNotice(''), 4000);
  };

  const totalEstimated = useMemo(
    () => computedList.reduce((acc, item) => acc + item.estimatedPrice, 0),
    [computedList]
  );
  const totalActual = useMemo(
    () =>
      computedList.reduce(
        (acc, item) => acc + (item.actualPrice !== undefined ? item.actualPrice : item.purchased ? item.estimatedPrice : 0),
        0
      ),
    [computedList]
  );
  const pendingCount = useMemo(() => computedList.filter((i) => !i.purchased).length, [computedList]);
  const budgetMxn = profile?.weeklyFoodBudgetMxn || 900;

  // Expiring soon pantry items (<= 4 days)
  const nearExpiryItems = useMemo(() => {
    const today = new Date(`${getTodayKey()}T12:00:00`).getTime();
    return pantry.filter((item) => {
      if (item.wasted || !item.expiryDate) return false;
      const exp = new Date(`${item.expiryDate}T12:00:00`).getTime();
      const diffDays = Math.ceil((exp - today) / 86400000);
      return diffDays <= 4;
    });
  }, [pantry]);

  const handleTogglePurchased = async (entry: ComputedShoppingEntry) => {
    await saveShoppingItem(
      {
        weekKey: selectedWeekKey,
        name: entry.name,
        category: entry.category,
        quantity: entry.neededQty,
        unit: entry.unit,
        estimatedPrice: entry.estimatedPrice,
        actualPrice: entry.actualPrice,
        purchased: !entry.purchased,
        isManual: entry.isManual,
      },
      entry.overrideId
    );
  };

  const handleActualPriceChange = async (entry: ComputedShoppingEntry, val: string) => {
    const num = parseFloat(val);
    await saveShoppingItem(
      {
        weekKey: selectedWeekKey,
        name: entry.name,
        category: entry.category,
        quantity: entry.neededQty,
        unit: entry.unit,
        estimatedPrice: entry.estimatedPrice,
        actualPrice: Number.isFinite(num) ? num : undefined,
        purchased: entry.purchased,
        isManual: entry.isManual,
      },
      entry.overrideId
    );
  };

  const handleAddManualShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shopName.trim()) return;
    await saveShoppingItem({
      weekKey: selectedWeekKey,
      name: shopName.trim(),
      category: shopCategory,
      quantity: Math.max(0.1, parseFloat(shopQty) || 1),
      unit: shopUnit.trim() || 'pieza',
      estimatedPrice: Math.max(0, parseFloat(shopEstPrice) || 0),
      purchased: false,
      isManual: true,
    });
    setShopName('');
    setShopQty('1');
    setShopEstPrice('25');
    setShowAddShop(false);
  };

  const openPantryForm = (item?: PantryItem) => {
    if (item) {
      setEditingPantryId(item.id);
      setPName(item.name);
      setPCategory(item.category);
      setPQty(String(item.quantity));
      setPUnit(item.unit);
      setPPurchaseDate(item.purchaseDate);
      setPExpiryDate(item.expiryDate);
      setPLocation(item.location);
    } else {
      setEditingPantryId(null);
      setPName('');
      setPCategory('Verduras');
      setPQty('1');
      setPUnit('pieza');
      setPPurchaseDate(getTodayKey());
      setPExpiryDate('');
      setPLocation('Refrigerador');
    }
    setShowAddPantry(true);
  };

  const handleSavePantry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    await savePantryItem(
      {
        name: pName.trim(),
        category: pCategory,
        quantity: Math.max(0.1, parseFloat(pQty) || 1),
        unit: pUnit.trim() || 'pieza',
        purchaseDate: pPurchaseDate || getTodayKey(),
        expiryDate: pExpiryDate || '',
        location: pLocation,
        wasted: false,
      },
      editingPantryId || undefined
    );
    setShowAddPantry(false);
    setEditingPantryId(null);
  };

  const buildPlainTextList = () => {
    const lines = [
      `Mi Salud 360 — Lista de compras`,
      `${formatWeekLabel(selectedWeekKey)} (${formatWeekFullSpan(selectedWeekKey)})`,
      `Estimado: $${Math.round(totalEstimated)} MXN`,
      '',
    ];
    for (const cat of SHOPPING_CATEGORIES) {
      const grp = computedList.filter((i) => i.category === cat && !i.purchased && i.toBuyQty > 0);
      if (grp.length === 0) continue;
      lines.push(`*${cat}*`);
      for (const item of grp) {
        lines.push(`- ${item.name}: ${item.toBuyQty} ${item.unit} (~$${item.estimatedPrice} MXN)`);
      }
      lines.push('');
    }
    return lines.join('\n');
  };

  const handleCopyList = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextList());
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2500);
    } catch {
      // Clipboard blocked
    }
  };

  const whatsappHref = useMemo(() => {
    return `https://wa.me/?text=${encodeURIComponent(buildPlainTextList())}`;
  }, [computedList, totalEstimated, selectedWeekKey]);

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Lista de compras y despensa
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Sincronizada automáticamente con tu menú semanal · Descuenta lo que ya tienes en casa
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setTab('lista')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              tab === 'lista'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            Lista de compras ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('despensa')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              tab === 'despensa'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Package className="w-4 h-4" />
            Mi despensa ({pantry.filter((p) => !p.wasted).length})
          </button>
        </div>
      </div>

      {/* Near-expiry gentle warning */}
      {nearExpiryItems.length > 0 && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900 dark:text-amber-100 space-y-1">
            <p className="font-semibold">
              Productos próximos a vencer ({nearExpiryItems.length})
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-200">
              {nearExpiryItems.map((i) => `${i.name} (${i.expiryDate})`).join(' · ')}. Revisa su olor, color y estado antes de consumirlos; si muestran señales de deterioro, deséchalos con seguridad.
            </p>
          </div>
        </div>
      )}

      {tab === 'lista' ? (
        <>
          {/* Week Selector Bar */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedWeekKey((k) => shiftWeekKey(k, -1))}
                aria-label="Semana anterior"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="px-2 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {formatWeekLabel(selectedWeekKey)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {getWeekRelativeLabel(selectedWeekKey)} · {formatWeekFullSpan(selectedWeekKey)}
                </p>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  {savedMenuForWeek ? 'Menú personalizado guardado' : 'Menú base listo para planear'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWeekKey((k) => shiftWeekKey(k, 1))}
                aria-label="Semana siguiente"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedWeekKey(currentWeekKey)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedWeekKey === currentWeekKey
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Semana actual
              </button>
              <button
                type="button"
                onClick={() => setSelectedWeekKey(nextWeekKey)}
                className={`min-h-[38px] px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                  selectedWeekKey === nextWeekKey
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50'
                }`}
              >
                Próxima semana (lunes)
              </button>
              {!savedMenuForWeek && (
                <button
                  type="button"
                  onClick={() => void handleCopyCurrentMenuToWeek()}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Guardar menú para esta semana
                </button>
              )}
            </div>
          </div>

          {weekMenuNotice && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              {weekMenuNotice}
            </div>
          )}

          {/* Summary & Actions Bar */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Presupuesto semanal</p>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">${budgetMxn} MXN</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Gasto estimado lista</p>
                <p className={`text-xl font-bold mt-0.5 ${totalEstimated > budgetMxn ? 'text-orange-600 dark:text-orange-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                  ${Math.round(totalEstimated)} MXN
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Gasto real registrado</p>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">${Math.round(totalActual)} MXN</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Pendientes por comprar</p>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  {pendingCount} <span className="text-xs font-normal text-slate-500">de {computedList.length}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddShop((s) => !s)}
                  className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Agregar producto
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-4 h-4 text-emerald-600" />
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={handleCopyList}
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Copy className="w-4 h-4" />
                  {copiedNotice ? 'Copiada' : 'Copiar'}
                </button>
                <button
                  type="button"
                  onClick={() => exportShoppingListPDF(computedList, selectedWeekKey)}
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  Imprimir
                </button>
              </div>
            </div>
          </div>

          {/* Add Manual Item Form */}
          {showAddShop && (
            <form
              onSubmit={handleAddManualShop}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 p-5 grid grid-cols-1 sm:grid-cols-6 gap-3"
            >
              <input
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Producto (ej. Limones)"
                className="sm:col-span-2 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
              <select
                value={shopCategory}
                onChange={(e) => setShopCategory(e.target.value as ShoppingCategory)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                {SHOPPING_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.5"
                  min="0.1"
                  value={shopQty}
                  onChange={(e) => setShopQty(e.target.value)}
                  className="w-20 min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
                />
                <input
                  type="text"
                  value={shopUnit}
                  onChange={(e) => setShopUnit(e.target.value)}
                  placeholder="unidad"
                  className="flex-1 min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <input
                type="number"
                min="0"
                value={shopEstPrice}
                onChange={(e) => setShopEstPrice(e.target.value)}
                placeholder="$ MXN"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
              >
                Guardar
              </button>
            </form>
          )}

          {/* Categorized Shopping List */}
          <div className="space-y-4">
            {SHOPPING_CATEGORIES.map((cat) => {
              const items = computedList.filter((i) => i.category === cat);
              if (items.length === 0) return null;
              return (
                <div
                  key={cat}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
                >
                  <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{cat}</h3>
                    <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {items.filter((i) => !i.purchased).length} pendientes
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {items.map((item) => (
                      <div
                        key={`${selectedWeekKey}__${item.key}`}
                        className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          item.purchased ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => handleTogglePurchased(item)}
                            aria-label={`Marcar ${item.name} como comprado`}
                            className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                              item.purchased
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 dark:border-slate-600 hover:border-emerald-500'
                            }`}
                          >
                            {item.purchased && <Check className="w-4 h-4" />}
                          </button>
                          <div>
                            <p
                              className={`text-sm font-medium ${
                                item.purchased
                                  ? 'line-through text-slate-500 dark:text-slate-400'
                                  : 'text-slate-900 dark:text-white'
                              }`}
                            >
                              {item.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              Comprar: <strong className="text-slate-800 dark:text-slate-200">{item.toBuyQty} {item.unit}</strong>
                              {item.pantryQty > 0 && ` · En despensa: ${item.pantryQty} ${item.unit}`}
                              {` · Est. $${item.estimatedPrice} MXN`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pl-9 sm:pl-0">
                          <label className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                            Real $
                            <input
                              type="number"
                              min="0"
                              defaultValue={item.actualPrice ?? ''}
                              placeholder={String(item.estimatedPrice)}
                              onBlur={(e) => handleActualPriceChange(item, e.target.value)}
                              className="w-20 min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white tabular-nums"
                            />
                          </label>
                          {item.isManual && item.overrideId && (
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteConfirm({ kind: 'shop', id: item.overrideId!, name: item.name })
                              }
                              aria-label="Eliminar producto"
                              className="min-h-[38px] min-w-[38px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      ) : (
        /* Despensa personal */
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Registra lo que ya tienes en refrigerador, congelador o despensa para evitar compras repetidas.
            </p>
            <button
              type="button"
              onClick={() => openPantryForm()}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium inline-flex items-center gap-1.5 shrink-0"
            >
              <Plus className="w-4 h-4" />
              Agregar a despensa
            </button>
          </div>

          {showAddPantry && (
            <form
              onSubmit={handleSavePantry}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900 p-5 space-y-4"
            >
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {editingPantryId ? 'Editar producto en despensa' : 'Nuevo producto en despensa'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Nombre exacto (ej. Avena en hojuelas)"
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
                <select
                  value={pCategory}
                  onChange={(e) => setPCategory(e.target.value as ShoppingCategory)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  {SHOPPING_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <select
                  value={pLocation}
                  onChange={(e) => setPLocation(e.target.value as PantryItem['location'])}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  <option value="Despensa">Despensa</option>
                  <option value="Refrigerador">Refrigerador</option>
                  <option value="Congelador">Congelador</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={pQty}
                    onChange={(e) => setPQty(e.target.value)}
                    placeholder="Cant."
                    className="w-24 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
                  />
                  <input
                    type="text"
                    value={pUnit}
                    onChange={(e) => setPUnit(e.target.value)}
                    placeholder="Unidad (g, ml, pieza)"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
                  Fecha de compra
                  <input
                    type="date"
                    value={pPurchaseDate}
                    onChange={(e) => setPPurchaseDate(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
                  Fecha aproximada de vencimiento
                  <input
                    type="date"
                    value={pExpiryDate}
                    onChange={(e) => setPExpiryDate(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                  />
                </label>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddPantry(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
                >
                  Guardar producto
                </button>
              </div>
            </form>
          )}

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {pantry.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Aún no tienes productos registrados en tu despensa.
              </div>
            ) : (
              pantry.map((item) => (
                <div
                  key={item.id}
                  className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    item.wasted ? 'opacity-55' : ''
                  }`}
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.name}{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                        · {item.quantity} {item.unit}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.location} · {item.category}
                      {item.expiryDate ? ` · Vence aprox. ${item.expiryDate}` : ''}
                      {item.wasted ? ' · Marcado como desperdiciado' : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openPantryForm(item)}
                      className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      Editar
                    </button>
                    {!item.wasted && (
                      <button
                        type="button"
                        onClick={() =>
                          savePantryItem(
                            {
                              name: item.name,
                              category: item.category,
                              quantity: item.quantity,
                              unit: item.unit,
                              purchaseDate: item.purchaseDate,
                              expiryDate: item.expiryDate,
                              location: item.location,
                              wasted: true,
                            },
                            item.id
                          )
                        }
                        className="min-h-[38px] px-3 rounded-lg border border-amber-200 dark:border-amber-800 text-xs font-medium text-amber-700 dark:text-amber-300"
                      >
                        Marcar vencido
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteConfirm({ kind: 'pantry', id: item.id, name: item.name })}
                      aria-label="Eliminar de despensa"
                      className="min-h-[38px] min-w-[38px] rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteConfirm)}
        title="Eliminar producto"
        description={`¿Deseas eliminar "${deleteConfirm?.name}" de forma permanente?`}
        confirmLabel="Eliminar"
        onCancel={() => setDeleteConfirm(null)}
        onConfirm={async () => {
          if (!deleteConfirm) return;
          if (deleteConfirm.kind === 'shop') {
            await deleteShoppingItem(deleteConfirm.id);
          } else {
            await deletePantryItem(deleteConfirm.id);
          }
          setDeleteConfirm(null);
        }}
      />
    </div>
  );
};
