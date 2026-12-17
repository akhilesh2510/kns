import { Product } from '../../models/Product.js';

export function buildMasterCoilFixture(overrides = {}) {
  const suffix = overrides.suffix || `${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
  return {
    sku: `COIL-TEST-${suffix}`,
    name: `Test HR Master Coil ${suffix}`,
    category: 'Coils',
    formFactor: 'Coil',
    materialType: 'Hot Rolled (HR)',
    grade: 'IS 2062 E250BR',
    coilNo: `K-TEST-${suffix}`,
    thickness: 3.0,
    width: 1250,
    quantity: 25.0,
    minThreshold: 5,
    unitPrice: 72000,
    costPrice: 68000,
    location: 'Yard A',
    supplier: 'SAIL',
    status: 'In Stock',
    ...overrides,
  };
}

export function buildSlitCoilFixture(overrides = {}) {
  const suffix = overrides.suffix || `${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
  return {
    sku: `SLIT-TEST-${suffix}`,
    name: `Test Slit Coil Strip ${suffix}`,
    category: 'Slit Coils',
    formFactor: 'Slit Coil',
    materialType: 'Hot Rolled (HR)',
    grade: 'IS 2062 E250BR',
    coilNo: `SL-TEST-${suffix}`,
    thickness: 2.0,
    width: 400,
    quantity: 10.0,
    minThreshold: 2,
    unitPrice: 69500,
    costPrice: 65000,
    location: 'D-34/1',
    supplier: 'Factory Slitting Line 1',
    status: 'In Stock',
    ...overrides,
  };
}

export async function seedCoil(overrides = {}) {
  return Product.create(buildMasterCoilFixture(overrides));
}

export async function seedSlitCoil(overrides = {}) {
  return Product.create(buildSlitCoilFixture(overrides));
}

export function buildProductionPlanPayload(coil, overrides = {}) {
  const suffix = `${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
  return {
    id: `JOB-TEST-${suffix}`,
    command: `CMD-TEST-${suffix}`,
    processingType: 'Cutting',
    machine: 'Machine 1',
    coilId: String(coil._id),
    coilNo: coil.coilNo,
    coilName: coil.name,
    grade: coil.grade,
    materialType: coil.materialType || 'Hot Rolled (HR)',
    thickness: String(coil.thickness || 3.0),
    width: String(coil.width || 1250),
    usedCoilWeight: 10.0,
    outputWeight: 9.8,
    pendingScrapMT: 0.2,
    isSameAsMasterCoil: false,
    cutSizes: [{ cutLength: 2500, numPieces: 132, weight: 9.8 }],
    linkedOrder: 'Test Stock Replenishment',
    priority: 'P1 - URGENT',
    ...overrides,
  };
}
