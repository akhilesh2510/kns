import React, { useState } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { useDialog } from '../../context/DialogContext';
import { 
  formatCurrency, 
  getStockStatus, 
  formatDate,
  isProductLowStock,
  isSlitCoil,
  isSheet,
  isMasterCoil,
  isScrap,
  hasMatchingMasterCoilInStock
} from '../../utils/formatters';
import { calculateSingleSheetWeightMT } from '../../utils/sheetsLedger';
import { ProductModal } from './ProductModal';
import { StockAdjustModal } from './StockAdjustModal';
import { PdfExportModal } from './PdfExportModal';
import { ReceiveStockModal, STEEL_GRADES } from './ReceiveStockModal';
import { QRCodeModal } from './QRCodeModal';
import { PendingInwardQueue } from './PendingInwardQueue';
import { StockNotificationBanner } from '../Notifications/StockNotificationBanner';
import './InventoryResponsive.css';
import { 
  Search, 
  Plus, 
  Trash2, 
  Edit3, 
  AlertCircle, 
  Truck, 
  Download,
  QrCode,
  Box,
  FileSpreadsheet,
  List,
  Edit,
  Disc,
  Layers,
  Scissors,
  Eye,
  Recycle,
  Loader2
} from 'lucide-react';
import { SheetsStockRegister } from './SheetsStockRegister';

export const InventoryView = ({ isPdfModalOpen, setIsPdfModalOpen }) => {
  const { products, categories, inwardLogs, archivedCoils = [], addProduct, updateProduct, deleteProduct, adjustStock, restoreCoilStock } = useInventory();
  const { currentUser, hasPermission, isAdmin, isManager, isWorker, canEditInventory, showAccessRestricted, canDownloadPdf } = useAuth();
  const { showToast, submitApprovalRequest, isDbLoading = false } = useDb();
  const { prompt, confirm } = useDialog();

  // Filter Controls State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedGrade, setSelectedGrade] = useState('All');
  const [stockStatusFilter, setStockStatusFilter] = useState('All');

  // Applied Filter Snapshot State
  const [appliedSearchTerm, setAppliedSearchTerm] = useState('');
  const [appliedCategory, setAppliedCategory] = useState('All');
  const [appliedGrade, setAppliedGrade] = useState('All');
  const [appliedStockStatusFilter, setAppliedStockStatusFilter] = useState('All');

  const [sortBy, setSortBy] = useState('name');
  const [activeStockTab, setActiveStockTab] = useState('coils'); // 'coils' | 'sheets' | 'slits' | 'scrap' | 'all' | 'sheets-ledger'

  // Separate Stock Subsets and Metrics
  const coilProducts = products.filter(isMasterCoil);
  const sheetProducts = products.filter(isSheet);
  const slitCoilProducts = products.filter(isSlitCoil);
  const scrapProducts = products.filter(isScrap);

  const coilsTotalMT = coilProducts.reduce((sum, p) => sum + (parseFloat(p.quantity) || 0), 0);
  const sheetsTotalMT = sheetProducts.reduce((sum, p) => sum + (parseFloat(p.quantity) || 0), 0);
  const slitsTotalMT = slitCoilProducts.reduce((sum, p) => sum + (parseFloat(p.quantity) || 0), 0);
  const scrapTotalMT = scrapProducts.reduce((sum, p) => sum + (parseFloat(p.quantity) || 0), 0);

  const sheetsTotalPcs = sheetProducts.reduce((sum, p) => {
    if (p.pieces) return sum + (parseInt(p.pieces) || 0);
    const sizeParts = (p.size || '').split('x');
    if (sizeParts.length >= 3) {
      const sw = calculateSingleSheetWeightMT(sizeParts[0], sizeParts[1], sizeParts[2]);
      if (sw > 0) return sum + Math.round((parseFloat(p.quantity) || 0) / sw);
    }
    return sum;
  }, 0);

  const slitsTotalPcs = slitCoilProducts.reduce((sum, p) => sum + (parseInt(p.pieces) || 0), 0);

  // Modals state
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustingProduct, setAdjustingProduct] = useState(null);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [qrModalProduct, setQrModalProduct] = useState(null);

  // Role-Based Permission Checks: Admin direct action, Purchase approval-gated
  const canAdd = false;
  const canEdit = isAdmin || isManager;
  const canDelete = isAdmin || isManager;
  const canAdjustStock = false;
  const canReceiveStock = hasPermission('RECEIVE_STOCK');
  const canViewCost = hasPermission('VIEW_COST_PRICE');

  // Extract unique grades dynamically from products + known steel grades (including CRFH)
  const availableGrades = Array.from(new Set([
    ...products.map(p => p.grade).filter(Boolean),
    ...STEEL_GRADES
  ]));

  const handleApplyFilters = () => {
    setAppliedSearchTerm(searchTerm);
    setAppliedCategory(selectedCategory);
    setAppliedGrade(selectedGrade);
    setAppliedStockStatusFilter(stockStatusFilter);
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedCategory('All');
    setSelectedGrade('All');
    setStockStatusFilter('All');
    setAppliedSearchTerm('');
    setAppliedCategory('All');
    setAppliedGrade('All');
    setAppliedStockStatusFilter('All');
  };

  // Active Category to use for Filtering: uses appliedCategory if set, or selectedCategory
  const activeCategory = appliedCategory !== 'All' ? appliedCategory : selectedCategory;
  const activeSearch = appliedSearchTerm || searchTerm;
  const activeGrade = appliedGrade !== 'All' ? appliedGrade : selectedGrade;
  const activeStatus = appliedStockStatusFilter !== 'All' ? appliedStockStatusFilter : stockStatusFilter;

  // Filter & Search Logic using Active State (Archived status draws from archivedCoils registry)
  const rawSource = activeStatus === 'Archived' ? archivedCoils : products;
  
  // Segment by active stock tab: Coils, Sheets, Slit Coils, Scrap, or All
  let sourceProducts = rawSource;
  if (activeStockTab === 'coils') {
    sourceProducts = rawSource.filter(isMasterCoil);
  } else if (activeStockTab === 'sheets') {
    sourceProducts = rawSource.filter(isSheet);
  } else if (activeStockTab === 'slits') {
    sourceProducts = rawSource.filter(isSlitCoil);
  } else if (activeStockTab === 'scrap') {
    sourceProducts = rawSource.filter(isScrap);
  }

  const filteredProducts = sourceProducts.filter(product => {
    const matchesSearch = 
      !activeSearch ||
      (product.name && product.name.toLowerCase().includes(activeSearch.toLowerCase())) ||
      (product.sku && product.sku.toLowerCase().includes(activeSearch.toLowerCase())) ||
      (product.coilNo && product.coilNo.toLowerCase().includes(activeSearch.toLowerCase())) ||
      (product.grade && product.grade.toLowerCase().includes(activeSearch.toLowerCase())) ||
      (product.size && product.size.toLowerCase().includes(activeSearch.toLowerCase())) ||
      (product.supplier && product.supplier.toLowerCase().includes(activeSearch.toLowerCase()));

    // AIRTIGHT CATEGORY FILTERING MATRIX
    let matchesCategory = true;
    if (activeCategory && activeCategory !== 'All') {
      const target = activeCategory.toLowerCase().trim();
      const prodCat = (product.category || '').toLowerCase().trim();
      const prodName = (product.name || '').toLowerCase().trim();
      const prodSku = (product.sku || '').toLowerCase().trim();
      const prodCoilNo = (product.coilNo || '').toLowerCase().trim();

      const isScrapProduct = isScrap(product);
      const isSheetProduct = !isScrapProduct && (prodCat.includes('sheet') || prodName.includes('sheet') || prodName.includes('cut steel') || prodSku.startsWith('sht') || prodCoilNo.startsWith('sh-'));
      const isSlitCoilProduct = !isScrapProduct && (prodCat.includes('slit') || prodName.includes('slit') || prodSku.includes('slit'));

      if (target.includes('scrap')) {
        matchesCategory = isScrapProduct;
      } else if (target.includes('sheet')) {
        matchesCategory = isSheetProduct;
      } else if (target.includes('slit')) {
        matchesCategory = isSlitCoilProduct;
      } else if (target.includes('coil')) {
        matchesCategory = !isScrapProduct && !isSheetProduct && !isSlitCoilProduct && (prodCat.includes('coil') || prodName.includes('coil') || prodCoilNo.startsWith('k-') || prodSku.startsWith('coil-'));
      } else {
        matchesCategory = prodCat === target;
      }
    }

    const matchesGrade = activeGrade === 'All' || (product.grade && product.grade.toLowerCase().includes(activeGrade.toLowerCase()));

    let matchesStatus = true;
    if (activeStatus === 'Low') {
      matchesStatus = isProductLowStock(product, products);
    } else if (activeStatus === 'Out') {
      matchesStatus = product.quantity === 0 && !isScrap(product) && !isSlitCoil(product) && !(isSheet(product) && hasMatchingMasterCoilInStock(product, products));
    } else if (activeStatus === 'In') {
      matchesStatus = !isProductLowStock(product, products) && product.quantity > 0;
    } else if (activeStatus === 'Archived') {
      matchesStatus = true;
    }

    return matchesSearch && matchesCategory && matchesGrade && matchesStatus;
  }).sort((a, b) => {
    if (sortBy === 'name') return (a.name || '').localeCompare(b.name || '');
    if (sortBy === 'sku') return (a.sku || '').localeCompare(b.sku || '');
    if (sortBy === 'qty-asc') return (a.quantity || 0) - (b.quantity || 0);
    if (sortBy === 'qty-desc') return (b.quantity || 0) - (a.quantity || 0);
    if (sortBy === 'price-desc') return (b.unitPrice || 0) - (a.unitPrice || 0);
    return 0;
  });

  const handleOpenAddModal = () => {
    showAccessRestricted('Access Restricted: Inventory can only be added through inward receiving or approved transactions.', 'Inventory Protected');
  };

  const handleOpenEditModal = (product) => {
    if (!canEdit) {
      showAccessRestricted('Access Restricted: Only Purchase and Admin roles can edit inventory items.');
      return;
    }
    setEditingProduct(product);
    setIsProductModalOpen(true);
  };

  const handleSaveProduct = async (formData) => {
    if (!editingProduct) return;

    if (isAdmin) {
      // Direct Admin execution: immediately updates Product in MongoDB and state
      updateProduct(editingProduct.id, formData);
      showToast({
        type: 'success',
        title: 'Inventory Item Updated',
        message: `Successfully updated ${formData.name} in inventory.`,
      });
      setIsProductModalOpen(false);
      setEditingProduct(null);
      return;
    }

    // Purchase role: approval-gated
    const reqId = `APPR-INV-EDIT-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const res = await submitApprovalRequest({
      requestId: reqId,
      requestType: 'INVENTORY_EDIT',
      status: 'PENDING_ADMIN_APPROVAL',
      module: 'Inventory',
      referenceId: editingProduct.sku || editingProduct.coilNo || editingProduct.id,
      referenceModel: 'Product',
      title: `Inventory Edit - ${formData.name}`,
      description: `Edit request for ${formData.name} (${formData.sku || editingProduct.sku})`,
      requestData: {
        originalRecordId: editingProduct.id || editingProduct._id,
        productId: editingProduct.id || editingProduct._id,
        originalData: editingProduct,
        proposedData: formData,
      },
    });

    if (res && res.success) {
      showToast({
        type: 'success',
        title: 'Edit Request Submitted',
        message: `Inventory edit for ${formData.name} submitted for Admin approval. Official record remains unchanged until approved.`,
      });
    }
    setIsProductModalOpen(false);
    setEditingProduct(null);
  };

  const handleDelete = async (id, name) => {
    if (!canDelete) {
      showAccessRestricted('Access Restricted: Only Purchase and Admin roles can delete inventory items.');
      return;
    }

    const target = products.find(p => p.id === id || p.sku === id || p.coilNo === id);
    const itemName = name || target?.name || 'this item';
    const itemSku = target?.sku || id;

    if (isAdmin) {
      const ok = await confirm({
        title: 'Delete Inventory Record',
        message: `Are you sure you want to permanently delete ${itemName} (${itemSku})? This will immediately remove it from MongoDB and active stock.`,
        confirmText: 'Delete Record',
        variant: 'danger',
      });
      if (ok) {
        deleteProduct(id);
        showToast({
          type: 'success',
          title: 'Inventory Item Deleted',
          message: `Successfully removed ${itemName} from active inventory.`,
        });
      }
      return;
    }

    // Purchase role: approval-gated
    const ok = await confirm({
      title: 'Request Inventory Deletion',
      message: `Submit request to delete ${itemName} (${itemSku})? This will require Administrator approval before being removed from stock.`,
      confirmText: 'Submit Deletion Request',
      variant: 'danger',
    });
    if (ok) {
      const reqId = `APPR-INV-DEL-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
      const res = await submitApprovalRequest({
        requestId: reqId,
        requestType: 'INVENTORY_DELETE',
        status: 'PENDING_ADMIN_APPROVAL',
        module: 'Inventory',
        referenceId: target?.sku || target?.coilNo || id,
        referenceModel: 'Product',
        title: `Inventory Deletion - ${itemName}`,
        description: `Deletion request for ${itemName} (${itemSku})`,
        requestData: {
          originalRecordId: id,
          productId: id,
          originalData: target || { id, name: itemName, sku: itemSku },
          requestedAction: 'DELETE',
        },
      });

      if (res && res.success) {
        showToast({
          type: 'success',
          title: 'Deletion Request Submitted',
          message: `Inventory deletion request for ${itemName} submitted for Admin approval. The item remains in stock until approved.`,
        });
      }
    }
  };

  return (
    <div className="inv-module-root">
      {/* Live Nearing Finish Banner */}
      <StockNotificationBanner onOpenReceiveModal={() => setIsReceiveModalOpen(true)} />

      {/* Top Header & Action Controls */}
      <div className="inv-header-bar">
        <div>
          <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)' }}>
            Steel Inventory Management
          </h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Separated Master Coils, Cut Sheets &amp; Slit Coils with QR Code Tracking &amp; Factory Stock Register
          </p>
        </div>

        <div className="inv-header-actions">
          {/* Receive Stock Button - Admin & Purchase */}
          {canReceiveStock ? (
            <button 
              onClick={() => setIsReceiveModalOpen(true)} 
              className="btn btn-success"
              style={{
                padding: '0.45rem 0.75rem',
                fontSize: '0.8rem',
                flex: '1 1 auto'
              }}
            >
              <Truck size={16} />
              <span className="hide-mobile">Receive Inward Stock</span>
              <span className="show-mobile">Receive Stock</span>
            </button>
          ) : (
            <div 
              className="badge badge-info" 
              style={{ 
                padding: '0.45rem 0.8rem', 
                fontSize: '0.78rem', 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '0.35rem'
              }}
            >
              <Eye size={14} color="var(--accent-text)" />
              <span>View-Only Inventory (Inward stock receipt managed by Admin &amp; Purchase)</span>
            </div>
          )}

          {/* PDF Download Button */}
          <button 
            onClick={() => setIsPdfModalOpen(true)}
            className="btn btn-secondary"
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem', flex: '1 1 auto' }}
          >
            <Download size={16} />
            <span className="hide-mobile">Export Stock PDF</span>
            <span className="show-mobile">Export PDF</span>
          </button>
        </div>
      </div>

      {/* 3 Dedicated Stock Summary Cards (Coils, Sheets, Slit Coils) */}
      <div className="inv-summary-cards">
        {/* Coil Stock Card */}
        <div 
          onClick={() => setActiveStockTab('coils')}
          className="glass-card" 
          style={{
            padding: '1.1rem 1.25rem',
            cursor: 'pointer',
            border: activeStockTab === 'coils' ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
            background: activeStockTab === 'coils' ? 'var(--bg-subtle)' : 'var(--bg-card)',
            borderRadius: 'var(--radius-lg)',
            transition: 'all 0.2s ease'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: 'var(--status-info-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent-text)'
              }}>
                <Disc size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: '800', margin: 0, color: 'var(--text-primary)' }}>Coil Stock</h4>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Primary Master Coils</span>
              </div>
            </div>
            <span className="badge badge-primary" style={{ fontSize: '0.7rem' }}>
              {coilProducts.length} Coils
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem' }}>
            <span style={{ fontSize: '1.6rem', fontWeight: '900', color: 'var(--accent-text)' }}>
              {coilsTotalMT.toFixed(2)}
            </span>
            <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-secondary)' }}>MT</span>
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            Raw master coils available in yard for CTL cutting or slitting
          </div>
        </div>

        {/* Sheet Stock Card */}
        <div 
          onClick={() => setActiveStockTab('sheets')}
          className="glass-card" 
          style={{
            padding: '1.1rem 1.25rem',
            cursor: 'pointer',
            border: activeStockTab === 'sheets' ? '2px solid var(--accent-primary)' : '1px solid var(--border-color)',
            background: activeStockTab === 'sheets' ? 'var(--bg-subtle)' : 'var(--bg-card)',
            borderRadius: 'var(--radius-lg)',
            transition: 'all 0.2s ease'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: 'var(--status-info-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent-text)'
              }}>
                <Scissors size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: '800', margin: 0, color: 'var(--text-primary)' }}>Sheet Stock</h4>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Cut Sheets (CTL Line Output)</span>
              </div>
            </div>
            <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
              {sheetProducts.length} Items
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem' }}>
            <span style={{ fontSize: '1.6rem', fontWeight: '900', color: 'var(--accent-text)' }}>
              {sheetsTotalMT.toFixed(2)}
            </span>
            <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-secondary)' }}>MT</span>
            {sheetsTotalPcs > 0 && (
              <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--accent-text)', marginLeft: 'auto' }}>
                ≈ {sheetsTotalPcs.toLocaleString('en-IN')} Pcs
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            Finished cut sheets in warehouse ready for dispatch or order allocation
          </div>
        </div>

        {/* Slit Coil Stock Card */}
        <div 
          onClick={() => setActiveStockTab('slits')}
          className="glass-card" 
          style={{
            padding: '1.1rem 1.25rem',
            cursor: 'pointer',
            border: activeStockTab === 'slits' ? '2px solid var(--cta-primary)' : '1px solid var(--border-color)',
            background: activeStockTab === 'slits' ? 'var(--cta-bg)' : 'var(--bg-card)',
            borderRadius: 'var(--radius-lg)',
            transition: 'all 0.2s ease'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: 'var(--cta-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--cta-text)'
              }}>
                <Layers size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: '800', margin: 0, color: 'var(--text-primary)' }}>Slit Coil Stock</h4>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Slit Coils (Slitting Line Output)</span>
              </div>
            </div>
            <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
              {slitCoilProducts.length} Items
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem' }}>
            <span style={{ fontSize: '1.6rem', fontWeight: '900', color: 'var(--cta-text)' }}>
              {slitsTotalMT.toFixed(2)}
            </span>
            <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-secondary)' }}>MT</span>
            {slitsTotalPcs > 0 && (
              <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--cta-text)', marginLeft: 'auto' }}>
                {slitsTotalPcs.toLocaleString('en-IN')} Pieces
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            Finished slit coils ready for dispatch or pipe/section manufacturing
          </div>
        </div>

        {/* Scrap Stock Card */}
        <div 
          onClick={() => setActiveStockTab('scrap')}
          className="glass-card" 
          style={{
            padding: '1.1rem 1.25rem',
            cursor: 'pointer',
            border: activeStockTab === 'scrap' ? '2px solid var(--brand-green)' : '1px solid var(--border-color)',
            background: activeStockTab === 'scrap' ? 'var(--status-success-bg)' : 'var(--bg-card)',
            borderRadius: 'var(--radius-lg)',
            transition: 'all 0.2s ease'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                backgroundColor: 'var(--status-success-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--status-success-text)'
              }}>
                <Recycle size={20} />
              </div>
              <div>
                <h4 style={{ fontSize: '0.92rem', fontWeight: '800', margin: 0, color: 'var(--text-primary)' }}>Scrap Stock</h4>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Tail-End Balance (&lt; 0.2 MT)</span>
              </div>
            </div>
            <span className="badge badge-success" style={{ fontSize: '0.7rem' }}>
              {scrapProducts.length} Items
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.4rem' }}>
            <span style={{ fontSize: '1.6rem', fontWeight: '900', color: 'var(--status-success-text)' }}>
              {scrapTotalMT.toFixed(3)}
            </span>
            <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-secondary)' }}>MT</span>
            {scrapTotalMT > 0 && (
              <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--status-success-text)', marginLeft: 'auto' }}>
                {Math.round(scrapTotalMT * 1000).toLocaleString('en-IN')} kg
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            Auto-routed full-coil remnants (&lt; 0.2 MT) in scrap recycling bay
          </div>
        </div>
      </div>

      {/* Stock Category Segmented Tab Navigation */}
      <div className="inv-tabs-bar">
        <button
          type="button"
          onClick={() => setActiveStockTab('coils')}
          className={`btn ${activeStockTab === 'coils' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.42rem 0.8rem', fontSize: '0.8rem', fontWeight: '800', gap: '0.35rem' }}
        >
          <Disc size={15} /> 🌀 Coil Stock ({coilProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveStockTab('sheets')}
          className={`btn ${activeStockTab === 'sheets' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.42rem 0.8rem', fontSize: '0.8rem', fontWeight: '800', gap: '0.35rem' }}
        >
          <Scissors size={15} /> 📄 Sheet Stock ({sheetProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveStockTab('slits')}
          className={`btn ${activeStockTab === 'slits' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.42rem 0.8rem', fontSize: '0.8rem', fontWeight: '800', gap: '0.35rem' }}
        >
          <Layers size={15} /> ✂️ Slit Coil Stock ({slitCoilProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveStockTab('scrap')}
          className={`btn ${activeStockTab === 'scrap' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.42rem 0.8rem', fontSize: '0.8rem', fontWeight: '800', gap: '0.35rem' }}
        >
          <Recycle size={15} /> ♻️ Scrap Stock ({scrapProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveStockTab('all')}
          className={`btn ${activeStockTab === 'all' ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '0.42rem 0.8rem', fontSize: '0.8rem', fontWeight: '800', gap: '0.35rem' }}
        >
          <List size={15} /> 📋 All Inventory ({products.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveStockTab('sheets-ledger')}
          className={`btn inv-tab-ledger-btn ${activeStockTab === 'sheets-ledger' ? 'btn-warning' : 'btn-outline'}`}
          style={{ 
            padding: '0.42rem 0.8rem', 
            fontSize: '0.8rem', 
            fontWeight: '800', 
            gap: '0.35rem', 
            borderColor: activeStockTab === 'sheets-ledger' ? undefined : 'var(--cta-border)', 
            color: activeStockTab === 'sheets-ledger' ? 'var(--btn-primary-text)' : 'var(--cta-text)' 
          }}
        >
          <FileSpreadsheet size={15} /> 📊 Factory Sheets Ledger
        </button>
      </div>

      {activeStockTab === 'sheets-ledger' ? (
        <SheetsStockRegister />
      ) : (
        <>


          {/* Search & Filter Toolbar */}
          <div className="glass-card inv-filter-toolbar">
            {/* Search Input */}
            <div className="inv-search-wrap">
              <Search size={18} color="var(--text-muted)" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                placeholder="Search by Coil No, item, size, grade, SKU..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-field"
                style={{ paddingLeft: '2.4rem' }}
              />
            </div>

            {/* Category, Grade & Status Filters + APPLY FILTERS BUTTON */}
            <div className="inv-filter-controls">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="select-field"
                style={{ flex: '1 1 135px', minWidth: '130px' }}
              >
                <option value="All">All Categories</option>
                {categories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>

              <select
                value={selectedGrade}
                onChange={(e) => setSelectedGrade(e.target.value)}
                className="select-field"
                style={{ flex: '1 1 135px', minWidth: '130px' }}
              >
                <option value="All">All Grades</option>
                {availableGrades.map(grade => (
                  <option key={grade} value={grade}>{grade}</option>
                ))}
              </select>

              <select
                value={stockStatusFilter}
                onChange={(e) => setStockStatusFilter(e.target.value)}
                className="select-field"
                style={{ flex: '1 1 145px', minWidth: '140px' }}
              >
                <option value="All">All Stock Statuses</option>
                <option value="In">In Stock</option>
                <option value="Low">Low Stock / Nearing Finish</option>
                <option value="Out">Out of Stock</option>
                <option value="Archived">Processed / Sold Coils ({archivedCoils.length})</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="select-field"
                style={{ flex: '1 1 145px', minWidth: '140px' }}
              >
                <option value="name">Sort by Item Name</option>
                <option value="sku">Sort by SKU / Coil No</option>
                <option value="qty-asc">Stock: Low to High</option>
                <option value="qty-desc">Stock: High to Low</option>
                {canViewCost && <option value="price-desc">Rate: High to Low</option>}
              </select>

              {/* ACTION BUTTONS: APPLY FILTERS + RESET FILTERS */}
              <div style={{ display: 'flex', gap: '0.4rem', flex: '1 1 auto', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  onClick={handleApplyFilters}
                  className="btn btn-cta"
                  style={{
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.8rem',
                    fontWeight: '800',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <Search size={15} />
                  <span>Apply Filters</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="btn btn-outline"
                  title="Reset all search and filter criteria"
                  style={{
                    padding: '0.45rem 0.65rem',
                    fontSize: '0.8rem',
                    fontWeight: '700'
                  }}
                >
                  🔄 Reset
                </button>
              </div>
            </div>
          </div>

          {/* Inventory Data Grid */}
          <div className="glass-card table-container">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>
                    {activeStockTab === 'coils' ? 'Coil No / Tag' : activeStockTab === 'sheets' ? 'Sheet SKU / Code' : activeStockTab === 'slits' ? 'Slit SKU / Tag' : activeStockTab === 'scrap' ? 'Scrap Code / Source' : 'Coil No / SKU'}
                  </th>
                  <th>
                    {activeStockTab === 'coils' ? 'Coil Description & Mill' : activeStockTab === 'sheets' ? 'Sheet Description' : activeStockTab === 'slits' ? 'Slit Description' : activeStockTab === 'scrap' ? 'Scrap Description & Origin' : 'Item & Metallurgical Specs'}
                  </th>
                  {activeStockTab === 'all' && <th>Category</th>}
                  <th>
                    {activeStockTab === 'coils' ? 'Coil Size (Thk x Width)' : activeStockTab === 'sheets' ? 'Dimensions (T x W x L)' : activeStockTab === 'slits' ? 'Slit Size (T x W)' : activeStockTab === 'scrap' ? 'Scrap Type / Spec' : 'Size / Grade'}
                  </th>
                  {activeStockTab !== 'all' && <th>Grade</th>}
                  <th>
                    {activeStockTab === 'coils' ? 'Coil Wt (MT)' : activeStockTab === 'scrap' ? 'Scrap Wt (MT)' : 'Stock Volume (MT)'}
                  </th>
                  {(activeStockTab === 'sheets' || activeStockTab === 'slits') && (
                    <th style={{ color: 'var(--accent-text)' }}>
                      {activeStockTab === 'sheets' ? 'Pieces (Pcs)' : 'Slit Pieces'}
                    </th>
                  )}
                  {canViewCost && <th>Rate (INR / MT)</th>}
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>QR Code &amp; Actions</th>
                </tr>
              </thead>
              <tbody>
                {isDbLoading && products.length === 0 ? (
                  <tr>
                    <td colSpan={(activeStockTab === 'sheets' || activeStockTab === 'slits' ? (canViewCost ? 10 : 9) : (canViewCost ? 9 : 8))} style={{ textAlign: 'center', padding: '3.5rem 1rem' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.75rem' }}>
                        <Loader2 size={28} className="spin" color="var(--accent-primary)" />
                        <strong style={{ fontSize: '1rem', color: 'var(--text-primary)' }}>Loading Inventory...</strong>
                        <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>Fetching latest stock records from MongoDB.</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={(activeStockTab === 'sheets' || activeStockTab === 'slits' ? (canViewCost ? 10 : 9) : (canViewCost ? 9 : 8))} style={{ textAlign: 'center', padding: '3.5rem 1rem' }}>
                      <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.75rem'
                      }}>
                        <div style={{
                          width: '52px',
                          height: '52px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--status-danger-bg)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          border: '1px solid var(--status-danger-border)'
                        }}>
                          <AlertCircle size={26} color="var(--status-danger-text)" />
                        </div>
                        <div>
                          <h4 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)', marginBottom: '0.2rem' }}>
                            No Data Available in {activeStockTab === 'coils' ? 'Coil Stock' : activeStockTab === 'sheets' ? 'Sheet Stock' : activeStockTab === 'slits' ? 'Slit Coil Stock' : activeStockTab === 'scrap' ? 'Scrap Stock' : 'Inventory'}
                          </h4>
                          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', maxWidth: '420px', margin: '0 auto' }}>
                            No items match your applied filters (Category: <strong>{appliedCategory}</strong>, Grade: <strong>{appliedGrade}</strong>, Status: <strong>{appliedStockStatusFilter}</strong>{appliedSearchTerm ? `, Search: "${appliedSearchTerm}"` : ''}).
                          </p>
                        </div>
                        <button
                          onClick={handleResetFilters}
                          className="btn btn-outline"
                          style={{ padding: '0.4rem 0.85rem', fontSize: '0.78rem', marginTop: '0.25rem' }}
                        >
                          🔄 Reset All Filters
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map(product => {
                    const status = getStockStatus(product.quantity, product.minThreshold, product, products);
                    const isNearingFinish = isProductLowStock(product, products);
                    const coilNoDisplay = product.coilNo || `CL-${product.sku}`;
                    const sizeDisplay = product.size || '3.0mm x 1250mm x C';
                    const gradeDisplay = product.grade || 'IS 2062 E250';

                    // Format Date DD-MM-YYYY
                    let rawDate = product.date || product.lastUpdated?.slice(0, 10) || new Date().toISOString().slice(0, 10);
                    let dateDisplay = rawDate;
                    if (rawDate.includes('-')) {
                      const parts = rawDate.split('-');
                      if (parts.length === 3 && parts[0].length === 4) {
                        dateDisplay = `${parts[2]}-${parts[1]}-${parts[0]}`;
                      }
                    }

                    return (
                      <tr key={product.id}>
                        {/* Date */}
                        <td>
                          <div style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                            {dateDisplay}
                          </div>
                        </td>

                        {/* Coil No & SKU */}
                        <td>
                          <div style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-text)' }}>
                            {coilNoDisplay}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            SKU: {product.sku}
                          </div>
                        </td>

                        {/* Details */}
                        <td>
                          <div style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
                            {product.name}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Yard: {product.location || 'Unassigned'} • Mill: {product.supplier || 'N/A'}
                          </div>
                        </td>

                        {/* Category (only when all) */}
                        {activeStockTab === 'all' && (
                          <td>
                            <span className="badge badge-neutral">{product.category}</span>
                          </td>
                        )}

                        {/* Size / Grade */}
                        <td>
                          <div style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                            {sizeDisplay}
                          </div>
                          {activeStockTab === 'all' && (
                            <span className="badge badge-warning" style={{ fontSize: '0.65rem', marginTop: '0.2rem' }}>
                              {gradeDisplay}
                            </span>
                          )}
                        </td>

                        {/* Grade (separate column for coils, sheets, slits) */}
                        {activeStockTab !== 'all' && (
                          <td>
                            <span className="badge badge-warning" style={{ fontSize: '0.72rem', fontWeight: '700' }}>
                              {gradeDisplay}
                            </span>
                          </td>
                        )}

                        {/* Stock Qty (MT) */}
                        <td>
                          {activeStatus === 'Archived' ? (
                            <div>
                              <span style={{ fontWeight: '800', fontSize: '1rem', color: 'var(--status-danger-text)' }}>
                                0.00 MT
                              </span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>
                                Fully Depleted
                              </span>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span style={{ fontWeight: '800', fontSize: '1rem', color: isNearingFinish ? 'var(--status-danger-text)' : 'var(--text-primary)' }}>
                                {product.quantity} MT
                              </span>
                              {canAdjustStock && (
                                <button
                                  onClick={() => {
                                    setAdjustingProduct(product);
                                    setIsAdjustModalOpen(true);
                                  }}
                                  className="btn btn-outline"
                                  title="Adjust Stock Quantity"
                                  style={{ padding: '0.15rem 0.35rem', fontSize: '0.68rem' }}
                                >
                                  +/-
                                </button>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Pieces (Nos) - for Sheets & Slits */}
                        {(activeStockTab === 'sheets' || activeStockTab === 'slits') && (
                          <td style={{ color: 'var(--accent-text)', fontWeight: '800', fontSize: '0.85rem' }}>
                            {(() => {
                              if (product.pieces) return `${parseInt(product.pieces).toLocaleString('en-IN')} pcs`;
                              if (isSheet(product)) {
                                const sizeParts = (product.size || '').split('x');
                                if (sizeParts.length >= 3) {
                                  const sw = calculateSingleSheetWeightMT(sizeParts[0], sizeParts[1], sizeParts[2]);
                                  if (sw > 0) return `≈ ${Math.round((parseFloat(product.quantity) || 0) / sw).toLocaleString('en-IN')} pcs`;
                                }
                              }
                              return '—';
                            })()}
                          </td>
                        )}

                        {/* Retail Rate */}
                        {canViewCost && (
                          <td style={{ fontWeight: '700' }}>
                            {formatCurrency(product.unitPrice)}
                          </td>
                        )}

                        {/* Status */}
                        <td>
                          {activeStatus === 'Archived' ? (
                            <div>
                              <span className="badge badge-secondary" title={product.depletedReason || 'Fully processed or sold'}>
                                Archived (Depleted)
                              </span>
                              {product.depletedReason && (
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem', maxWidth: '160px' }}>
                                  {product.depletedReason}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className={`badge ${status.badgeClass}`}>
                              {status.label}
                            </span>
                          )}
                        </td>

                        {/* Actions & QR Code Button */}
                        <td style={{ textAlign: 'right' }}>
                          {activeStatus === 'Archived' ? (
                            <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                              {isAdmin ? (
                                <button
                                  onClick={async () => {
                                    const input = await prompt({
                                      title: 'Restore Coil Stock',
                                      message: `Enter stock quantity (MT) to restore coil ${product.coilNo || product.name} to active stock:`,
                                      defaultValue: '20.0',
                                      placeholder: 'Quantity in MT...',
                                      confirmText: 'Restore Stock',
                                      variant: 'success'
                                    });
                                    if (input && !isNaN(parseFloat(input)) && parseFloat(input) > 0) {
                                      restoreCoilStock(product.id, product.coilNo, parseFloat(input), {
                                        coilName: product.name,
                                        grade: product.grade,
                                        size: product.size,
                                        reason: 'Restored from Archived Coils registry'
                                      });
                                    }
                                  }}
                                  className="btn btn-primary"
                                  title="Restore this coil back into active inventory"
                                  style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem' }}
                                >
                                  <span>🔄 Restore Coil</span>
                                </button>
                              ) : (
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                                  Depleted / Archived
                                </span>
                              )}
                            </div>
                          ) : (
                            <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                              {/* QR CODE BUTTON */}
                              <button
                                onClick={() => setQrModalProduct(product)}
                                className="btn btn-primary"
                                title="Generate & View QR Code Tag"
                                style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem' }}
                              >
                                <QrCode size={15} />
                                <span>QR Tag</span>
                              </button>

                              {/* CTL (Cut-to-Length) Option for Slit Coils */}
                              {isSlitCoil(product) && (parseFloat(product.quantity) || 0) > 0 && canEdit && (
                                <button
                                  onClick={() => {
                                    localStorage.setItem('pending_production_order', JSON.stringify({
                                      type: 'CTL_SLIT_COIL',
                                      processingType: 'CTL',
                                      sourceCategory: 'Slit Coils',
                                      coilId: product._id || product.id,
                                      coilNo: product.coilNo || product.sku,
                                      coilName: product.name,
                                      grade: product.grade,
                                      materialType: product.materialType,
                                      thickness: product.thickness,
                                      width: product.width,
                                      quantity: parseFloat(product.quantity) || 0,
                                    }));
                                    window.location.hash = '#planning';
                                  }}
                                  className="btn btn-outline"
                                  title="Process this Slit Coil via CTL (Cut to Length)"
                                  style={{
                                    padding: '0.4rem 0.65rem',
                                    fontSize: '0.78rem',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.25rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--accent-primary)',
                                    color: 'var(--accent-primary)',
                                  }}
                                >
                                  <Scissors size={14} />
                                  <span>CTL</span>
                                </button>
                              )}

                              {canEdit && (
                                <button
                                  onClick={() => handleOpenEditModal(product)}
                                  className="btn btn-secondary"
                                  title="Edit Product"
                                  style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                                >
                                  <Edit size={14} />
                                  <span>Edit</span>
                                </button>
                              )}

                              {canDelete && (
                                <button
                                  onClick={() => handleDelete(product.id, product.name)}
                                  className="btn btn-danger"
                                  title="Delete Product permanently from Inventory"
                                  style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontWeight: '800' }}
                                >
                                  <Trash2 size={14} />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Modals */}
      <ProductModal
        isOpen={isProductModalOpen}
        onClose={() => {
          setIsProductModalOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveProduct}
        onDelete={(id, name) => handleDelete(id, name)}
        product={editingProduct}
        categories={categories}
      />

      <StockAdjustModal
        isOpen={isAdjustModalOpen}
        onClose={() => setIsAdjustModalOpen(false)}
        onConfirm={adjustStock}
        product={adjustingProduct}
      />

      <ReceiveStockModal
        isOpen={isReceiveModalOpen}
        onClose={() => setIsReceiveModalOpen(false)}
      />

      <QRCodeModal
        isOpen={!!qrModalProduct}
        onClose={() => setQrModalProduct(null)}
        product={qrModalProduct}
      />

      <PdfExportModal
        isOpen={isPdfModalOpen}
        onClose={() => setIsPdfModalOpen(false)}
        products={products}
        categories={categories}
      />
    </div>
  );
};
