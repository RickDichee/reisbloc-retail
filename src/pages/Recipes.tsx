import { useEffect, useMemo, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  UtensilsCrossed,
  Package,
  Plus,
  Trash2,
  AlertTriangle,
  Search,
  Save,
  X,
  Pencil,
  TrendingUp,
  Layers,
  Loader2,
} from 'lucide-react'
import DashboardLayout from '@/components/layout/DashboardLayout'
import { useAppStore } from '@/store/appStore'
import { supabase } from '@/config/supabase'
import supabaseService from '@/services/supabaseService'
import { tenantHasFeature } from '@/config/tenantFeatures'
import { BRANDING } from '@/config/branding'
import { isAdminOrManagement } from '@/config/roles'
import { Product } from '@/types/index'

interface Ingredient {
  id: string
  organization_id: string
  name: string
  unit: string
  current_stock: number
  minimum_stock: number
  unit_cost: number
  supplier?: string | null
  active: boolean
}

interface RecipeItemRow {
  id: string
  product_id: string
  ingredient_id: string
  quantity: number
}

export default function Recipes() {
  const { currentUser, organizationSettings } = useAppStore()
  const activeOrgId = currentUser?.organizationId || organizationSettings?.id || null
  const hasRecipes = tenantHasFeature(activeOrgId, 'recipesModule') || BRANDING.isCombosCafe
  const canEdit = isAdminOrManagement(currentUser?.role)

  const [tab, setTab] = useState<'ingredients' | 'recipes'>('recipes')
  const [ingredients, setIngredients] = useState<Ingredient[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [recipeItems, setRecipeItems] = useState<RecipeItemRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  // Modal insumo
  const [ingredientModal, setIngredientModal] = useState<Partial<Ingredient> | null>(null)
  const [savingIng, setSavingIng] = useState(false)

  // Modal receta de producto
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [draftLines, setDraftLines] = useState<Array<{ ingredient_id: string; quantity: number }>>([])
  const [savingRecipe, setSavingRecipe] = useState(false)

  const loadAll = async () => {
    if (!activeOrgId) return
    setLoading(true)
    try {
      const [ingRes, recRes, prods] = await Promise.all([
        supabase
          .from('ingredients')
          .select('*')
          .eq('organization_id', activeOrgId)
          .eq('active', true)
          .order('name', { ascending: true }),
        supabase
          .from('recipe_items')
          .select('id, product_id, ingredient_id, quantity')
          .eq('organization_id', activeOrgId),
        supabaseService.getAllRetailProducts(activeOrgId),
      ])

      if (!ingRes.error && ingRes.data) {
        setIngredients(
          ingRes.data.map((r: any) => ({
            ...r,
            current_stock: Number(r.current_stock || 0),
            minimum_stock: Number(r.minimum_stock || 0),
            unit_cost: Number(r.unit_cost || 0),
          }))
        )
      }
      if (!recRes.error && recRes.data) {
        setRecipeItems(
          recRes.data.map((r: any) => ({
            ...r,
            quantity: Number(r.quantity || 0),
          }))
        )
      }
      setProducts(prods || [])
    } catch (err) {
      console.error('Error loading recipes/ingredients:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (currentUser && hasRecipes && activeOrgId) {
      void loadAll()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, activeOrgId, hasRecipes])

  if (!currentUser) return <Navigate to="/login" replace />
  if (!hasRecipes) return <Navigate to="/inventory" replace />

  const ingredientMap = useMemo(() => {
    const map = new Map<string, Ingredient>()
    ingredients.forEach(i => map.set(i.id, i))
    return map
  }, [ingredients])

  const lowStockCount = useMemo(
    () => ingredients.filter(i => i.current_stock <= i.minimum_stock).length,
    [ingredients]
  )

  const totalInventoryValue = useMemo(
    () => ingredients.reduce((sum, i) => sum + i.current_stock * i.unit_cost, 0),
    [ingredients]
  )

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return ingredients
    return ingredients.filter(i => i.name.toLowerCase().includes(q) || (i.supplier || '').toLowerCase().includes(q))
  }, [ingredients, search])

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return products
    return products.filter(p => p.name.toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q))
  }, [products, search])

  const getProductRecipeCost = (productId: string) => {
    const lines = recipeItems.filter(r => r.product_id === productId)
    return lines.reduce((sum, l) => {
      const ing = ingredientMap.get(l.ingredient_id)
      return sum + l.quantity * (ing?.unit_cost || 0)
    }, 0)
  }

  const handleSaveIngredient = async () => {
    if (!ingredientModal || !activeOrgId) return
    if (!ingredientModal.name?.trim()) {
      alert('Escribe el nombre del insumo.')
      return
    }
    setSavingIng(true)
    try {
      const payload = {
        organization_id: activeOrgId,
        name: ingredientModal.name.trim(),
        unit: ingredientModal.unit || 'pz',
        current_stock: Number(ingredientModal.current_stock || 0),
        minimum_stock: Number(ingredientModal.minimum_stock || 0),
        unit_cost: Number(ingredientModal.unit_cost || 0),
        supplier: ingredientModal.supplier?.trim() || null,
        updated_at: new Date().toISOString(),
      }
      if (ingredientModal.id) {
        const { error } = await supabase.from('ingredients').update(payload).eq('id', ingredientModal.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('ingredients').insert(payload)
        if (error) throw error
      }
      setIngredientModal(null)
      await loadAll()
    } catch (err: any) {
      alert('Error guardando insumo: ' + (err?.message || err))
    } finally {
      setSavingIng(false)
    }
  }

  const handleQuickStockAdjust = async (ing: Ingredient, delta: number) => {
    if (!canEdit) return
    const next = Math.max(0, Math.round((ing.current_stock + delta) * 100) / 100)
    setIngredients(prev => prev.map(i => (i.id === ing.id ? { ...i, current_stock: next } : i)))
    const { error } = await supabase
      .from('ingredients')
      .update({ current_stock: next, updated_at: new Date().toISOString() })
      .eq('id', ing.id)
    if (error) {
      alert('Error ajustando stock: ' + error.message)
      void loadAll()
    }
  }

  const handleDeleteIngredient = async (ing: Ingredient) => {
    if (!canEdit) return
    const ok = window.confirm(`¿Eliminar el insumo "${ing.name}"?\nSe desactivará del inventario y dejará de descontarse en futuras ventas.`)
    if (!ok) return
    const { error } = await supabase
      .from('ingredients')
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq('id', ing.id)
    if (error) {
      alert('Error eliminando insumo: ' + error.message)
      return
    }
    await loadAll()
  }

  const openRecipeEditor = (prod: Product) => {
    const existing = recipeItems
      .filter(r => r.product_id === prod.id)
      .map(r => ({ ingredient_id: r.ingredient_id, quantity: r.quantity }))
    setDraftLines(existing)
    setEditingProduct(prod)
  }

  const handleSaveRecipe = async () => {
    if (!editingProduct || !activeOrgId) return
    setSavingRecipe(true)
    try {
      const { error: delErr } = await supabase
        .from('recipe_items')
        .delete()
        .eq('organization_id', activeOrgId)
        .eq('product_id', editingProduct.id)
      if (delErr) throw delErr

      const validLines = draftLines.filter(l => l.ingredient_id && Number(l.quantity) > 0)
      if (validLines.length > 0) {
        const { error: insErr } = await supabase.from('recipe_items').insert(
          validLines.map(l => ({
            organization_id: activeOrgId,
            product_id: editingProduct.id,
            ingredient_id: l.ingredient_id,
            quantity: Number(l.quantity),
          }))
        )
        if (insErr) throw insErr
      }

      setEditingProduct(null)
      await loadAll()
    } catch (err: any) {
      alert('Error guardando receta: ' + (err?.message || err))
    } finally {
      setSavingRecipe(false)
    }
  }

  return (
    <DashboardLayout>
      <div className="space-y-5">
        {/* Header */}
        <div className="bg-[#4A2511] text-white rounded-2xl p-5 shadow-lg border border-[#C87D1E]/30 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-[#C87D1E]/20 border border-[#C87D1E]/40 text-amber-300">
              <UtensilsCrossed size={24} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                Control de Costos y Materia Prima
              </p>
              <h1 className="text-2xl font-black tracking-tight">Insumos y Recetas</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-black/25 p-1 rounded-xl flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTab('recipes')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                  tab === 'recipes' ? 'bg-[#C87D1E] text-white' : 'text-amber-100/80 hover:text-white'
                }`}
              >
                <Layers size={14} /> Recetas ({products.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('ingredients')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                  tab === 'ingredients' ? 'bg-[#C87D1E] text-white' : 'text-amber-100/80 hover:text-white'
                }`}
              >
                <Package size={14} /> Insumos ({ingredients.length})
              </button>
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={() =>
                  setIngredientModal({ name: '', unit: 'pz', current_stock: 0, minimum_stock: 5, unit_cost: 0 })
                }
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} /> Nuevo Insumo
              </button>
            )}
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-50 text-[#C87D1E]">
              <Package size={20} />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">Total Insumos</p>
              <p className="text-xl font-black text-slate-900">{ingredients.length}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className={`p-2.5 rounded-xl ${lowStockCount > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'}`}>
              <AlertTriangle size={20} />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">Stock Bajo</p>
              <p className={`text-xl font-black ${lowStockCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {lowStockCount}
              </p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp size={20} />
            </div>
            <div>
              <p className="text-[11px] font-bold text-slate-500 uppercase">Valor en Insumos</p>
              <p className="text-xl font-black text-slate-900">${totalInventoryValue.toFixed(2)}</p>
            </div>
          </div>
        </div>

        {/* Buscador */}
        <div className="relative">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder={tab === 'recipes' ? 'Buscar platillo o combo...' : 'Buscar insumo o proveedor...'}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:border-[#4A2511]"
          />
        </div>

        {loading ? (
          <div className="py-12 text-center text-slate-500 font-bold flex items-center justify-center gap-2">
            <Loader2 size={18} className="animate-spin" /> Cargando insumos y recetas...
          </div>
        ) : tab === 'recipes' ? (
          /* TAB RECETAS */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredProducts.map(prod => {
              const lines = recipeItems.filter(r => r.product_id === prod.id)
              const cost = getProductRecipeCost(prod.id)
              const price = Number(prod.price || 0)
              const margin = price > 0 ? ((price - cost) / price) * 100 : 0

              return (
                <div key={prod.id} className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#C87D1E]">
                          {prod.category || 'Menú'}
                        </span>
                        <h3 className="font-black text-base text-slate-900">{prod.name}</h3>
                      </div>
                      <span className="font-black text-sm text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                        ${price.toFixed(0)}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                      <div>
                        <p className="text-[10px] font-bold text-slate-500 uppercase">Costo Receta</p>
                        <p className="font-black text-slate-900">${cost.toFixed(2)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold text-slate-500 uppercase">Margen</p>
                        <p className={`font-black ${margin >= 50 ? 'text-emerald-600' : margin > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                          {lines.length > 0 ? `${margin.toFixed(0)}%` : 'Sin receta'}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1">
                      {lines.length === 0 ? (
                        <p className="text-xs text-slate-400 italic">Sin insumos vinculados aún.</p>
                      ) : (
                        lines.map(l => {
                          const ing = ingredientMap.get(l.ingredient_id)
                          return (
                            <div key={l.id} className="flex items-center justify-between text-xs text-slate-700">
                              <span className="truncate pr-2">• {ing?.name || 'Insumo'}</span>
                              <span className="font-bold text-slate-900 shrink-0">
                                {l.quantity} {ing?.unit || 'pz'}
                              </span>
                            </div>
                          )
                        })
                      )}
                    </div>
                  </div>

                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => openRecipeEditor(prod)}
                      className="w-full py-2 bg-[#FAF3E8] hover:bg-[#4A2511] text-[#4A2511] hover:text-white border border-[#E7D6C1] font-black text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Pencil size={13} /> Editar Receta
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          /* TAB INSUMOS */
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-black">Insumo</th>
                    <th className="px-4 py-3 font-black">Stock Actual</th>
                    <th className="px-4 py-3 font-black">Mínimo</th>
                    <th className="px-4 py-3 font-black">Costo Unit.</th>
                    <th className="px-4 py-3 font-black text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredIngredients.map(ing => {
                    const isLow = ing.current_stock <= ing.minimum_stock
                    return (
                      <tr key={ing.id} className={isLow ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{ing.name}</p>
                          {ing.supplier && <p className="text-[11px] text-slate-400">{ing.supplier}</p>}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`font-black ${isLow ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {ing.current_stock} {ing.unit}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-500 font-semibold">
                          {ing.minimum_stock} {ing.unit}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-800">
                          ${ing.unit_cost.toFixed(2)} / {ing.unit}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canEdit && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleQuickStockAdjust(ing, ing.unit === 'g' || ing.unit === 'ml' ? -100 : -1)}
                                className="px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-black cursor-pointer"
                                title="Merma / salida rápida"
                              >
                                -{ing.unit === 'g' || ing.unit === 'ml' ? '100' : '1'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleQuickStockAdjust(ing, ing.unit === 'g' || ing.unit === 'ml' ? 500 : 10)}
                                className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-black cursor-pointer"
                                title="Entrada rápida de stock"
                              >
                                +{ing.unit === 'g' || ing.unit === 'ml' ? '500' : '10'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setIngredientModal(ing)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                title="Editar insumo"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteIngredient(ing)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                                title="Eliminar insumo"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Modal Crear / Editar Insumo */}
      {ingredientModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-lg text-slate-900">
                {ingredientModal.id ? 'Editar Insumo' : 'Nuevo Insumo'}
              </h3>
              <button type="button" onClick={() => setIngredientModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">Nombre *</label>
                <input
                  type="text"
                  value={ingredientModal.name || ''}
                  onChange={e => setIngredientModal({ ...ingredientModal, name: e.target.value })}
                  placeholder="Ej. Queso Mozzarella, Pan Baguette..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">Unidad</label>
                  <select
                    value={ingredientModal.unit || 'pz'}
                    onChange={e => setIngredientModal({ ...ingredientModal, unit: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold bg-white"
                  >
                    <option value="pz">Piezas (pz)</option>
                    <option value="g">Gramos (g)</option>
                    <option value="ml">Mililitros (ml)</option>
                    <option value="kg">Kilogramos (kg)</option>
                    <option value="l">Litros (l)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">Costo Unitario ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={ingredientModal.unit_cost ?? 0}
                    onChange={e => setIngredientModal({ ...ingredientModal, unit_cost: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">Stock Actual</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={ingredientModal.current_stock ?? 0}
                    onChange={e => setIngredientModal({ ...ingredientModal, current_stock: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">Stock Mínimo</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={ingredientModal.minimum_stock ?? 0}
                    onChange={e => setIngredientModal({ ...ingredientModal, minimum_stock: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">Proveedor (opcional)</label>
                <input
                  type="text"
                  value={ingredientModal.supplier || ''}
                  onChange={e => setIngredientModal({ ...ingredientModal, supplier: e.target.value })}
                  placeholder="Ej. Costco, Central de Abastos, Panadería..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setIngredientModal(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingIng}
                onClick={handleSaveIngredient}
                className="px-4 py-2 rounded-xl bg-[#4A2511] hover:bg-[#361A0B] text-white text-xs font-black flex items-center gap-1.5"
              >
                <Save size={14} /> Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editar Receta */}
      {editingProduct && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#4A2511] text-white flex items-center justify-between">
              <div>
                <h3 className="font-black text-base">Receta: {editingProduct.name}</h3>
                <p className="text-xs text-amber-200">Precio venta: ${Number(editingProduct.price || 0).toFixed(2)}</p>
              </div>
              <button type="button" onClick={() => setEditingProduct(null)} className="p-1 text-amber-200 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {draftLines.map((line, idx) => {
                const ing = ingredientMap.get(line.ingredient_id)
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={line.ingredient_id}
                      onChange={e =>
                        setDraftLines(prev => prev.map((l, i) => (i === idx ? { ...l, ingredient_id: e.target.value } : l)))
                      }
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold bg-white"
                    >
                      <option value="">Selecciona insumo...</option>
                      {ingredients.map(i => (
                        <option key={i.id} value={i.id}>
                          {i.name} ({i.unit} · ${i.unit_cost.toFixed(2)})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.1"
                      step="0.1"
                      value={line.quantity}
                      onChange={e =>
                        setDraftLines(prev => prev.map((l, i) => (i === idx ? { ...l, quantity: parseFloat(e.target.value) || 0 } : l)))
                      }
                      className="w-20 px-2.5 py-2 border border-slate-300 rounded-xl text-xs font-black text-right"
                    />
                    <span className="text-xs font-bold text-slate-500 w-7">{ing?.unit || 'pz'}</span>
                    <button
                      type="button"
                      onClick={() => setDraftLines(prev => prev.filter((_, i) => i !== idx))}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                )
              })}

              <button
                type="button"
                onClick={() => setDraftLines(prev => [...prev, { ingredient_id: ingredients[0]?.id || '', quantity: 1 }])}
                className="w-full py-2 border-2 border-dashed border-slate-300 hover:border-[#C87D1E] text-slate-600 hover:text-[#4A2511] rounded-xl text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Plus size={14} /> Agregar Insumo a la Receta
              </button>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <div className="text-xs font-bold text-slate-700">
                Costo estimado:{' '}
                <span className="font-black text-[#4A2511]">
                  $
                  {draftLines
                    .reduce((s, l) => s + Number(l.quantity || 0) * (ingredientMap.get(l.ingredient_id)?.unit_cost || 0), 0)
                    .toFixed(2)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setEditingProduct(null)} className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold">
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={savingRecipe}
                  onClick={handleSaveRecipe}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
                >
                  <Save size={14} /> Guardar Receta
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  )
}
