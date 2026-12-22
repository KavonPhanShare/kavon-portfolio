import os
import json
import sqlite3
from datetime import datetime
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

DB_FILE = os.path.join(os.path.dirname(__file__), "projects.db")

router = APIRouter(prefix="/api/construction", tags=["Construction Inventory & Quotation"])


def _get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_construction_db():
    conn = _get_db()
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS construction_materials (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sku TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            unit TEXT NOT NULL,
            unit_cost REAL NOT NULL DEFAULT 0.0,
            stock_qty REAL NOT NULL DEFAULT 0.0,
            reorder_level REAL NOT NULL DEFAULT 5.0,
            supplier TEXT DEFAULT '',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS construction_products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            description TEXT DEFAULT '',
            labor_cost_per_unit REAL NOT NULL DEFAULT 0.0,
            default_markup_pct REAL NOT NULL DEFAULT 15.0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS construction_bom_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_id INTEGER NOT NULL,
            material_id INTEGER NOT NULL,
            qty_per_unit REAL NOT NULL,
            UNIQUE(product_id, material_id),
            FOREIGN KEY (product_id) REFERENCES construction_products(id) ON DELETE CASCADE,
            FOREIGN KEY (material_id) REFERENCES construction_materials(id) ON DELETE RESTRICT
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS construction_quotes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            quote_number TEXT UNIQUE NOT NULL,
            client_name TEXT NOT NULL,
            project_title TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'draft',
            items_json TEXT NOT NULL DEFAULT '[]',
            bom_snapshot_json TEXT NOT NULL DEFAULT '[]',
            materials_subtotal REAL NOT NULL DEFAULT 0.0,
            labor_subtotal REAL NOT NULL DEFAULT 0.0,
            markup_pct REAL NOT NULL DEFAULT 15.0,
            markup_amount REAL NOT NULL DEFAULT 0.0,
            tax_pct REAL NOT NULL DEFAULT 0.0,
            tax_amount REAL NOT NULL DEFAULT 0.0,
            grand_total REAL NOT NULL DEFAULT 0.0,
            inventory_deducted INTEGER NOT NULL DEFAULT 0,
            notes TEXT DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            fulfilled_at TIMESTAMP
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS construction_stock_movements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            material_id INTEGER NOT NULL,
            change_qty REAL NOT NULL,
            balance_after REAL NOT NULL,
            reason TEXT NOT NULL,
            reference_quote_id INTEGER,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (material_id) REFERENCES construction_materials(id) ON DELETE CASCADE
        )
    """)
    conn.commit()

    # Seed realistic initial construction materials & assemblies if empty
    cur.execute("SELECT COUNT(*) FROM construction_materials")
    if cur.fetchone()[0] == 0:
        seed_materials = [
            ("MAT-DOOR-01", "Solid Wood Entry Door", "Doors & Windows", "unit", 220.00, 25, 5, "Caribbean Timber Supply"),
            ("MAT-DOOR-02", "Interior Flush Door", "Doors & Windows", "unit", 95.00, 40, 8, "Caribbean Timber Supply"),
            ("MAT-WIN-01", "Aluminum Sliding Window (4x4ft)", "Doors & Windows", "unit", 165.00, 35, 8, "Island Glass & Aluminum"),
            ("MAT-PLMB-01", "Porcelain Toilet Suite", "Plumbing", "unit", 190.00, 20, 4, "Hardware & Lumber Ltd"),
            ("MAT-PLMB-02", "Bathroom Vanity & Sink Set", "Plumbing", "unit", 260.00, 15, 3, "Hardware & Lumber Ltd"),
            ("MAT-PLMB-03", "PVC Plumbing Pipe (10ft)", "Plumbing", "length", 14.50, 120, 20, "Hardware & Lumber Ltd"),
            ("MAT-TILE-01", "Ceramic Floor Tiles (Box / 15 sq ft)", "Flooring & Tiles", "box", 28.00, 240, 40, "Tile City Warehouse"),
            ("MAT-ROOF-01", "Corrugated Aluzinc Roof Sheet (12ft)", "Roofing", "sheet", 34.00, 220, 40, "Steel & Roof Co."),
            ("MAT-ROOF-02", "Treated Roof Rafter Lumber (2x6x16ft)", "Roofing", "length", 24.00, 160, 30, "Caribbean Timber Supply"),
            ("MAT-MAS-01", "Portland Cement (42.5kg Bag)", "Masonry & Concrete", "bag", 12.50, 450, 80, "Carib Cement Depot"),
            ("MAT-MAS-02", "Concrete Hollow Block (6-inch)", "Masonry & Concrete", "block", 1.85, 3500, 500, "BlockWorks Jamaica"),
            ("MAT-PNT-01", "Weatherproof Emulsion Paint (Gallon)", "Finishing & Paint", "gallon", 38.00, 90, 15, "Sherwin Building Supply"),
        ]
        cur.executemany(
            """
            INSERT INTO construction_materials (sku, name, category, unit, unit_cost, stock_qty, reorder_level, supplier)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            seed_materials
        )
        conn.commit()

        # Log initial opening stock
        cur.execute("SELECT id, stock_qty FROM construction_materials")
        for m in cur.fetchall():
            cur.execute(
                """
                INSERT INTO construction_stock_movements (material_id, change_qty, balance_after, reason)
                VALUES (?, ?, ?, ?)
                """,
                (m["id"], m["stock_qty"], m["stock_qty"], "Initial Warehouse Stock")
            )
        conn.commit()

    cur.execute("SELECT COUNT(*) FROM construction_products")
    if cur.fetchone()[0] == 0:
        cur.execute("SELECT id, sku FROM construction_materials")
        sku_to_id = {r["sku"]: r["id"] for r in cur.fetchall()}

        seed_products = [
            (
                "CONST-HOUSE-2BR",
                "Standard 2-Bedroom Concrete House",
                "Complete shell and interior finish including doors, windows, toilets, floor tiling, masonry walls, and aluzinc roof.",
                6500.00,
                15.0,
                [
                    ("MAT-DOOR-01", 2),
                    ("MAT-DOOR-02", 4),
                    ("MAT-WIN-01", 6),
                    ("MAT-PLMB-01", 2),
                    ("MAT-PLMB-02", 2),
                    ("MAT-PLMB-03", 14),
                    ("MAT-TILE-01", 45),
                    ("MAT-ROOF-01", 42),
                    ("MAT-ROOF-02", 28),
                    ("MAT-MAS-01", 95),
                    ("MAT-MAS-02", 850),
                    ("MAT-PNT-01", 12),
                ]
            ),
            (
                "CONST-BATH-UNIT",
                "Complete Bathroom Build / Remodel",
                "Full tiled bathroom assembly with toilet suite, vanity sink, plumbing pipework, door, and painted finish.",
                1250.00,
                18.0,
                [
                    ("MAT-DOOR-02", 1),
                    ("MAT-PLMB-01", 1),
                    ("MAT-PLMB-02", 1),
                    ("MAT-PLMB-03", 5),
                    ("MAT-TILE-01", 10),
                    ("MAT-MAS-01", 8),
                    ("MAT-PNT-01", 2),
                ]
            ),
            (
                "CONST-GARAGE-1C",
                "Covered Single-Car Concrete Garage",
                "Reinforced block structure with roof framing, aluzinc roof sheets, entry door, window, and weatherproof paint.",
                2100.00,
                15.0,
                [
                    ("MAT-DOOR-01", 1),
                    ("MAT-WIN-01", 2),
                    ("MAT-ROOF-01", 18),
                    ("MAT-ROOF-02", 12),
                    ("MAT-MAS-01", 35),
                    ("MAT-MAS-02", 320),
                    ("MAT-PNT-01", 5),
                ]
            ),
        ]

        for code, name, desc, labor, markup, bom_list in seed_products:
            cur.execute(
                """
                INSERT INTO construction_products (code, name, description, labor_cost_per_unit, default_markup_pct)
                VALUES (?, ?, ?, ?, ?)
                """,
                (code, name, desc, labor, markup)
            )
            pid = cur.lastrowid
            for sku, qty in bom_list:
                if sku in sku_to_id:
                    cur.execute(
                        """
                        INSERT INTO construction_bom_items (product_id, material_id, qty_per_unit)
                        VALUES (?, ?, ?)
                        """,
                        (pid, sku_to_id[sku], qty)
                    )
        conn.commit()

    conn.close()


init_construction_db()


# --- Pydantic Models ---
class MaterialCreate(BaseModel):
    sku: str
    name: str
    category: str = "General"
    unit: str = "unit"
    unit_cost: float = Field(..., ge=0)
    stock_qty: float = Field(0.0, ge=0)
    reorder_level: float = Field(5.0, ge=0)
    supplier: Optional[str] = ""


class MaterialUpdate(BaseModel):
    sku: Optional[str] = None
    name: Optional[str] = None
    category: Optional[str] = None
    unit: Optional[str] = None
    unit_cost: Optional[float] = Field(None, ge=0)
    reorder_level: Optional[float] = Field(None, ge=0)
    supplier: Optional[str] = None


class StockAdjustmentRequest(BaseModel):
    change_qty: float
    reason: str = "Manual Inventory Adjustment"


class BomItemInput(BaseModel):
    material_id: int
    qty_per_unit: float = Field(..., gt=0)


class ProductCreate(BaseModel):
    code: str
    name: str
    description: Optional[str] = ""
    labor_cost_per_unit: float = Field(0.0, ge=0)
    default_markup_pct: float = Field(15.0, ge=0)
    bom_items: List[BomItemInput] = Field(default_factory=list)


class ProductUpdate(BaseModel):
    code: Optional[str] = None
    name: Optional[str] = None
    description: Optional[str] = None
    labor_cost_per_unit: Optional[float] = Field(None, ge=0)
    default_markup_pct: Optional[float] = Field(None, ge=0)
    bom_items: Optional[List[BomItemInput]] = None


class QuoteProductItem(BaseModel):
    product_id: int
    quantity: int = Field(..., gt=0)


class QuoteCalculateRequest(BaseModel):
    items: List[QuoteProductItem]
    markup_pct: float = Field(15.0, ge=0)
    tax_pct: float = Field(0.0, ge=0)


class QuoteCreateRequest(BaseModel):
    client_name: str
    project_title: str
    items: List[QuoteProductItem]
    markup_pct: float = Field(15.0, ge=0)
    tax_pct: float = Field(0.0, ge=0)
    notes: Optional[str] = ""
    deduct_immediately: bool = False


# --- Helper: Compute Quote Breakdown ---
def _compute_quote_breakdown(
    conn: sqlite3.Connection,
    items: List[QuoteProductItem],
    markup_pct: float,
    tax_pct: float
) -> Dict[str, Any]:
    if not items:
        raise HTTPException(status_code=400, detail="Add at least one construction product to calculate a quotation.")

    cur = conn.cursor()
    product_lines = []
    material_totals: Dict[int, Dict[str, Any]] = {}
    labor_subtotal = 0.0

    for item in items:
        cur.execute("SELECT * FROM construction_products WHERE id = ?", (item.product_id,))
        prod = cur.fetchone()
        if not prod:
            raise HTTPException(status_code=404, detail=f"Construction product ID {item.product_id} not found.")

        cur.execute(
            """
            SELECT b.material_id, b.qty_per_unit, m.sku, m.name, m.category, m.unit, m.unit_cost, m.stock_qty
            FROM construction_bom_items b
            JOIN construction_materials m ON m.id = b.material_id
            WHERE b.product_id = ?
            ORDER BY m.category, m.name
            """,
            (item.product_id,)
        )
        bom_rows = cur.fetchall()
        if not bom_rows:
            raise HTTPException(
                status_code=400,
                detail=f"Construction type '{prod['name']}' has no materials assigned in its Bill of Materials."
            )

        unit_mat_cost = 0.0
        for br in bom_rows:
            mid = br["material_id"]
            req_for_this_line = round(float(br["qty_per_unit"]) * item.quantity, 4)
            unit_mat_cost += float(br["qty_per_unit"]) * float(br["unit_cost"])

            if mid not in material_totals:
                material_totals[mid] = {
                    "material_id": mid,
                    "sku": br["sku"],
                    "name": br["name"],
                    "category": br["category"],
                    "unit": br["unit"],
                    "unit_cost": round(float(br["unit_cost"]), 2),
                    "stock_qty": round(float(br["stock_qty"]), 4),
                    "required_qty": 0.0,
                    "line_cost": 0.0,
                    "shortage_qty": 0.0,
                    "in_stock": True,
                }
            material_totals[mid]["required_qty"] = round(
                material_totals[mid]["required_qty"] + req_for_this_line, 4
            )

        line_labor = round(float(prod["labor_cost_per_unit"]) * item.quantity, 2)
        labor_subtotal += line_labor
        product_lines.append({
            "product_id": prod["id"],
            "code": prod["code"],
            "product_name": prod["name"],
            "quantity": item.quantity,
            "unit_material_cost": round(unit_mat_cost, 2),
            "unit_labor_cost": round(float(prod["labor_cost_per_unit"]), 2),
            "line_materials_cost": round(unit_mat_cost * item.quantity, 2),
            "line_labor_cost": line_labor,
        })

    materials_subtotal = 0.0
    has_shortages = False
    bom_list = []
    for mid, mdata in sorted(material_totals.items(), key=lambda kv: (kv[1]["category"], kv[1]["name"])):
        mdata["line_cost"] = round(mdata["required_qty"] * mdata["unit_cost"], 2)
        materials_subtotal += mdata["line_cost"]
        if mdata["stock_qty"] < mdata["required_qty"]:
            mdata["shortage_qty"] = round(mdata["required_qty"] - mdata["stock_qty"], 4)
            mdata["in_stock"] = False
            has_shortages = True
        bom_list.append(mdata)

    materials_subtotal = round(materials_subtotal, 2)
    labor_subtotal = round(labor_subtotal, 2)
    base_cost = round(materials_subtotal + labor_subtotal, 2)
    markup_amount = round(base_cost * (markup_pct / 100.0), 2)
    pre_tax_total = round(base_cost + markup_amount, 2)
    tax_amount = round(pre_tax_total * (tax_pct / 100.0), 2)
    grand_total = round(pre_tax_total + tax_amount, 2)

    return {
        "product_lines": product_lines,
        "materials_required": bom_list,
        "materials_subtotal": materials_subtotal,
        "labor_subtotal": labor_subtotal,
        "markup_pct": round(markup_pct, 2),
        "markup_amount": markup_amount,
        "tax_pct": round(tax_pct, 2),
        "tax_amount": tax_amount,
        "grand_total": grand_total,
        "has_shortages": has_shortages,
    }


def _deduct_quote_inventory(conn: sqlite3.Connection, quote_id: int, quote_number: str, bom_list: List[Dict[str, Any]]):
    """Atomically verify stock and deduct required materials for a quote. Caller holds transaction."""
    cur = conn.cursor()
    shortages = []
    current_stocks: Dict[int, float] = {}

    for m in bom_list:
        mid = int(m["material_id"])
        req = float(m["required_qty"])
        cur.execute("SELECT id, name, sku, unit, stock_qty FROM construction_materials WHERE id = ?", (mid,))
        row = cur.fetchone()
        if not row:
            shortages.append(f"{m['name']} (material deleted)")
            continue
        avail = float(row["stock_qty"])
        current_stocks[mid] = avail
        if avail < req:
            shortages.append(f"{row['name']} (need {req:g} {row['unit']}, only {avail:g} in stock)")

    if shortages:
        raise HTTPException(
            status_code=409,
            detail="Insufficient inventory to fulfill quotation: " + "; ".join(shortages)
        )

    for m in bom_list:
        mid = int(m["material_id"])
        req = float(m["required_qty"])
        new_bal = round(current_stocks[mid] - req, 4)
        cur.execute(
            """
            UPDATE construction_materials
            SET stock_qty = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (new_bal, mid)
        )
        cur.execute(
            """
            INSERT INTO construction_stock_movements (material_id, change_qty, balance_after, reason, reference_quote_id)
            VALUES (?, ?, ?, ?, ?)
            """,
            (mid, -req, new_bal, f"Deducted for Quote {quote_number}", quote_id)
        )


# --- SUMMARY ENDPOINT ---
@router.get("/summary")
def get_construction_summary():
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) AS cnt, COALESCE(SUM(stock_qty * unit_cost), 0) AS total_val FROM construction_materials")
        mat_row = cur.fetchone()
        cur.execute("SELECT COUNT(*) AS cnt FROM construction_materials WHERE stock_qty <= reorder_level")
        low_stock_cnt = cur.fetchone()["cnt"]
        cur.execute("SELECT COUNT(*) AS cnt FROM construction_products")
        prod_cnt = cur.fetchone()["cnt"]
        cur.execute(
            """
            SELECT
                COUNT(*) AS total_quotes,
                SUM(CASE WHEN status = 'fulfilled' THEN 1 ELSE 0 END) AS fulfilled_quotes,
                COALESCE(SUM(CASE WHEN status = 'fulfilled' THEN grand_total ELSE 0 END), 0) AS fulfilled_revenue
            FROM construction_quotes
            """
        )
        q_row = cur.fetchone()
        return {
            "total_materials": mat_row["cnt"],
            "inventory_value": round(float(mat_row["total_val"]), 2),
            "low_stock_count": low_stock_cnt,
            "total_products": prod_cnt,
            "total_quotes": q_row["total_quotes"] or 0,
            "fulfilled_quotes": q_row["fulfilled_quotes"] or 0,
            "fulfilled_revenue": round(float(q_row["fulfilled_revenue"] or 0), 2),
        }
    finally:
        conn.close()


# --- MATERIALS INVENTORY ENDPOINTS ---
@router.get("/materials")
def list_materials():
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("SELECT * FROM construction_materials ORDER BY category, name")
        rows = [dict(r) for r in cur.fetchall()]
        for r in rows:
            r["stock_value"] = round(float(r["stock_qty"]) * float(r["unit_cost"]), 2)
            if r["stock_qty"] <= 0:
                r["stock_status"] = "out_of_stock"
            elif r["stock_qty"] <= r["reorder_level"]:
                r["stock_status"] = "low_stock"
            else:
                r["stock_status"] = "in_stock"
        return rows
    finally:
        conn.close()


@router.post("/materials")
def create_material(payload: MaterialCreate):
    sku = payload.sku.strip().upper()
    name = payload.name.strip()
    if not sku or not name:
        raise HTTPException(status_code=400, detail="SKU and Material Name are required.")

    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO construction_materials (sku, name, category, unit, unit_cost, stock_qty, reorder_level, supplier)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                sku,
                name,
                payload.category.strip() or "General",
                payload.unit.strip() or "unit",
                round(payload.unit_cost, 2),
                round(payload.stock_qty, 4),
                round(payload.reorder_level, 4),
                (payload.supplier or "").strip(),
            )
        )
        mid = cur.lastrowid
        if payload.stock_qty > 0:
            cur.execute(
                """
                INSERT INTO construction_stock_movements (material_id, change_qty, balance_after, reason)
                VALUES (?, ?, ?, ?)
                """,
                (mid, round(payload.stock_qty, 4), round(payload.stock_qty, 4), "Opening Stock Added")
            )
        conn.commit()
        cur.execute("SELECT * FROM construction_materials WHERE id = ?", (mid,))
        return dict(cur.fetchone())
    except sqlite3.IntegrityError:
        conn.rollback()
        raise HTTPException(status_code=409, detail=f"Material with SKU '{sku}' already exists.")
    finally:
        conn.close()


@router.put("/materials/{material_id}")
def update_material(material_id: int, payload: MaterialUpdate):
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("SELECT * FROM construction_materials WHERE id = ?", (material_id,))
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Material not found.")

        sku = payload.sku.strip().upper() if payload.sku is not None else existing["sku"]
        name = payload.name.strip() if payload.name is not None else existing["name"]
        category = payload.category.strip() if payload.category is not None else existing["category"]
        unit = payload.unit.strip() if payload.unit is not None else existing["unit"]
        unit_cost = round(payload.unit_cost, 2) if payload.unit_cost is not None else existing["unit_cost"]
        reorder_level = round(payload.reorder_level, 4) if payload.reorder_level is not None else existing["reorder_level"]
        supplier = payload.supplier.strip() if payload.supplier is not None else existing["supplier"]

        cur.execute(
            """
            UPDATE construction_materials
            SET sku = ?, name = ?, category = ?, unit = ?, unit_cost = ?, reorder_level = ?, supplier = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (sku, name, category, unit, unit_cost, reorder_level, supplier, material_id)
        )
        conn.commit()
        cur.execute("SELECT * FROM construction_materials WHERE id = ?", (material_id,))
        return dict(cur.fetchone())
    except sqlite3.IntegrityError:
        conn.rollback()
        raise HTTPException(status_code=409, detail="Another material already uses that SKU.")
    finally:
        conn.close()


@router.post("/materials/{material_id}/adjust-stock")
def adjust_material_stock(material_id: int, payload: StockAdjustmentRequest):
    if payload.change_qty == 0:
        raise HTTPException(status_code=400, detail="Stock adjustment quantity cannot be zero.")

    conn = _get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        cur = conn.cursor()
        cur.execute("SELECT * FROM construction_materials WHERE id = ?", (material_id,))
        mat = cur.fetchone()
        if not mat:
            raise HTTPException(status_code=404, detail="Material not found.")

        new_qty = round(float(mat["stock_qty"]) + float(payload.change_qty), 4)
        if new_qty < 0:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot reduce stock below 0 (current stock: {mat['stock_qty']:g} {mat['unit']})."
            )

        cur.execute(
            "UPDATE construction_materials SET stock_qty = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
            (new_qty, material_id)
        )
        cur.execute(
            """
            INSERT INTO construction_stock_movements (material_id, change_qty, balance_after, reason)
            VALUES (?, ?, ?, ?)
            """,
            (material_id, round(payload.change_qty, 4), new_qty, payload.reason.strip() or "Stock Adjustment")
        )
        conn.commit()
        cur.execute("SELECT * FROM construction_materials WHERE id = ?", (material_id,))
        return dict(cur.fetchone())
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.delete("/materials/{material_id}")
def delete_material(material_id: int):
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) AS cnt FROM construction_bom_items WHERE material_id = ?", (material_id,))
        if cur.fetchone()["cnt"] > 0:
            raise HTTPException(
                status_code=409,
                detail="Cannot delete material because it is currently used in one or more Construction Types. Remove it from those BOMs first."
            )
        cur.execute("DELETE FROM construction_materials WHERE id = ?", (material_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Material not found.")
        conn.commit()
        return {"success": True, "message": "Material deleted."}
    finally:
        conn.close()


# --- CONSTRUCTION TYPES / BOM ENDPOINTS ---
@router.get("/products")
def list_products():
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("SELECT * FROM construction_products ORDER BY name")
        products = [dict(r) for r in cur.fetchall()]

        for p in products:
            cur.execute(
                """
                SELECT b.id, b.material_id, b.qty_per_unit,
                       m.sku, m.name AS material_name, m.category, m.unit, m.unit_cost, m.stock_qty
                FROM construction_bom_items b
                JOIN construction_materials m ON m.id = b.material_id
                WHERE b.product_id = ?
                ORDER BY m.category, m.name
                """,
                (p["id"],)
            )
            bom = [dict(b) for b in cur.fetchall()]
            material_cost_per_unit = 0.0
            max_buildable = None
            bottleneck = None

            for b in bom:
                b["line_cost_per_unit"] = round(float(b["qty_per_unit"]) * float(b["unit_cost"]), 2)
                material_cost_per_unit += b["line_cost_per_unit"]
                possible = int(float(b["stock_qty"]) // float(b["qty_per_unit"])) if float(b["qty_per_unit"]) > 0 else 0
                if max_buildable is None or possible < max_buildable:
                    max_buildable = possible
                    bottleneck = b["material_name"]

            p["bom_items"] = bom
            p["material_cost_per_unit"] = round(material_cost_per_unit, 2)
            p["total_cost_per_unit"] = round(material_cost_per_unit + float(p["labor_cost_per_unit"]), 2)
            p["max_buildable_units"] = max_buildable if max_buildable is not None else 0
            p["bottleneck_material"] = bottleneck

        return products
    finally:
        conn.close()


@router.post("/products")
def create_product(payload: ProductCreate):
    code = payload.code.strip().upper()
    name = payload.name.strip()
    if not code or not name:
        raise HTTPException(status_code=400, detail="Product code and name are required.")

    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO construction_products (code, name, description, labor_cost_per_unit, default_markup_pct)
            VALUES (?, ?, ?, ?, ?)
            """,
            (code, name, (payload.description or "").strip(), round(payload.labor_cost_per_unit, 2), round(payload.default_markup_pct, 2))
        )
        pid = cur.lastrowid
        for b in payload.bom_items:
            cur.execute(
                """
                INSERT INTO construction_bom_items (product_id, material_id, qty_per_unit)
                VALUES (?, ?, ?)
                """,
                (pid, b.material_id, round(b.qty_per_unit, 4))
            )
        conn.commit()
        return {"success": True, "id": pid, "message": f"Created construction type '{name}'."}
    except sqlite3.IntegrityError as e:
        conn.rollback()
        raise HTTPException(status_code=409, detail=f"Construction type code '{code}' already exists or duplicate material in BOM: {str(e)}")
    finally:
        conn.close()


@router.put("/products/{product_id}")
def update_product(product_id: int, payload: ProductUpdate):
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("SELECT * FROM construction_products WHERE id = ?", (product_id,))
        existing = cur.fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Construction type not found.")

        code = payload.code.strip().upper() if payload.code is not None else existing["code"]
        name = payload.name.strip() if payload.name is not None else existing["name"]
        desc = payload.description.strip() if payload.description is not None else existing["description"]
        labor = round(payload.labor_cost_per_unit, 2) if payload.labor_cost_per_unit is not None else existing["labor_cost_per_unit"]
        markup = round(payload.default_markup_pct, 2) if payload.default_markup_pct is not None else existing["default_markup_pct"]

        cur.execute(
            """
            UPDATE construction_products
            SET code = ?, name = ?, description = ?, labor_cost_per_unit = ?, default_markup_pct = ?
            WHERE id = ?
            """,
            (code, name, desc, labor, markup, product_id)
        )

        if payload.bom_items is not None:
            cur.execute("DELETE FROM construction_bom_items WHERE product_id = ?", (product_id,))
            for b in payload.bom_items:
                cur.execute(
                    """
                    INSERT INTO construction_bom_items (product_id, material_id, qty_per_unit)
                    VALUES (?, ?, ?)
                    """,
                    (product_id, b.material_id, round(b.qty_per_unit, 4))
                )

        conn.commit()
        return {"success": True, "id": product_id, "message": f"Updated construction type '{name}'."}
    except sqlite3.IntegrityError:
        conn.rollback()
        raise HTTPException(status_code=409, detail="Duplicate product code or duplicate material in BOM.")
    finally:
        conn.close()


@router.delete("/products/{product_id}")
def delete_product(product_id: int):
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("DELETE FROM construction_products WHERE id = ?", (product_id,))
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Construction type not found.")
        conn.commit()
        return {"success": True, "message": "Construction type deleted."}
    finally:
        conn.close()


# --- QUOTATION ENGINE & FULFILLMENT ENDPOINTS ---
@router.post("/quotes/calculate")
def calculate_quote(payload: QuoteCalculateRequest):
    conn = _get_db()
    try:
        return _compute_quote_breakdown(conn, payload.items, payload.markup_pct, payload.tax_pct)
    finally:
        conn.close()


@router.get("/quotes")
def list_quotes():
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("SELECT * FROM construction_quotes ORDER BY id DESC")
        quotes = []
        for r in cur.fetchall():
            d = dict(r)
            d["product_lines"] = json.loads(d.pop("items_json") or "[]")
            d["materials_required"] = json.loads(d.pop("bom_snapshot_json") or "[]")
            d["inventory_deducted"] = bool(d["inventory_deducted"])
            quotes.append(d)
        return quotes
    finally:
        conn.close()


@router.post("/quotes")
def create_quote(payload: QuoteCreateRequest):
    client = payload.client_name.strip()
    title = payload.project_title.strip()
    if not client or not title:
        raise HTTPException(status_code=400, detail="Client Name and Project Title are required.")

    conn = _get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        calc = _compute_quote_breakdown(conn, payload.items, payload.markup_pct, payload.tax_pct)

        cur = conn.cursor()
        cur.execute("SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM construction_quotes")
        next_num = cur.fetchone()["next_id"]
        quote_number = f"CQ-{datetime.now().strftime('%Y')}-{next_num:04d}"

        status = "fulfilled" if payload.deduct_immediately else "draft"
        fulfilled_at = datetime.now().isoformat(sep=" ", timespec="seconds") if payload.deduct_immediately else None

        cur.execute(
            """
            INSERT INTO construction_quotes (
                quote_number, client_name, project_title, status,
                items_json, bom_snapshot_json,
                materials_subtotal, labor_subtotal,
                markup_pct, markup_amount,
                tax_pct, tax_amount,
                grand_total, inventory_deducted, notes, fulfilled_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                quote_number,
                client,
                title,
                status,
                json.dumps(calc["product_lines"]),
                json.dumps(calc["materials_required"]),
                calc["materials_subtotal"],
                calc["labor_subtotal"],
                calc["markup_pct"],
                calc["markup_amount"],
                calc["tax_pct"],
                calc["tax_amount"],
                calc["grand_total"],
                1 if payload.deduct_immediately else 0,
                (payload.notes or "").strip(),
                fulfilled_at,
            )
        )
        qid = cur.lastrowid

        if payload.deduct_immediately:
            _deduct_quote_inventory(conn, qid, quote_number, calc["materials_required"])

        conn.commit()
        return {
            "success": True,
            "id": qid,
            "quote_number": quote_number,
            "status": status,
            "grand_total": calc["grand_total"],
            "inventory_deducted": payload.deduct_immediately,
            "message": (
                f"Quotation {quote_number} fulfilled and materials deducted from inventory."
                if payload.deduct_immediately
                else f"Quotation {quote_number} saved as draft."
            )
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to create quotation: {str(e)}")
    finally:
        conn.close()


@router.post("/quotes/{quote_id}/fulfill")
def fulfill_quote(quote_id: int):
    """Approve a draft quotation and atomically deduct its required materials from warehouse inventory."""
    conn = _get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        cur = conn.cursor()
        cur.execute("SELECT * FROM construction_quotes WHERE id = ?", (quote_id,))
        quote = cur.fetchone()
        if not quote:
            raise HTTPException(status_code=404, detail="Quotation not found.")
        if quote["inventory_deducted"] or quote["status"] == "fulfilled":
            raise HTTPException(status_code=400, detail="Inventory has already been deducted for this quotation.")
        if quote["status"] == "cancelled":
            raise HTTPException(status_code=400, detail="Cannot fulfill a cancelled quotation.")

        bom_list = json.loads(quote["bom_snapshot_json"] or "[]")
        _deduct_quote_inventory(conn, quote_id, quote["quote_number"], bom_list)

        cur.execute(
            """
            UPDATE construction_quotes
            SET status = 'fulfilled', inventory_deducted = 1, fulfilled_at = CURRENT_TIMESTAMP
            WHERE id = ?
            """,
            (quote_id,)
        )
        conn.commit()
        return {
            "success": True,
            "quote_number": quote["quote_number"],
            "message": f"Quotation {quote['quote_number']} fulfilled and materials deducted from inventory."
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.post("/quotes/{quote_id}/cancel")
def cancel_quote(quote_id: int):
    """Cancel a quotation; if materials were already deducted, atomically return them to inventory."""
    conn = _get_db()
    try:
        conn.execute("BEGIN IMMEDIATE")
        cur = conn.cursor()
        cur.execute("SELECT * FROM construction_quotes WHERE id = ?", (quote_id,))
        quote = cur.fetchone()
        if not quote:
            raise HTTPException(status_code=404, detail="Quotation not found.")
        if quote["status"] == "cancelled":
            raise HTTPException(status_code=400, detail="Quotation is already cancelled.")

        restocked = False
        if quote["inventory_deducted"]:
            bom_list = json.loads(quote["bom_snapshot_json"] or "[]")
            for m in bom_list:
                mid = int(m["material_id"])
                req = float(m["required_qty"])
                cur.execute("SELECT stock_qty FROM construction_materials WHERE id = ?", (mid,))
                row = cur.fetchone()
                if row:
                    new_bal = round(float(row["stock_qty"]) + req, 4)
                    cur.execute(
                        "UPDATE construction_materials SET stock_qty = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                        (new_bal, mid)
                    )
                    cur.execute(
                        """
                        INSERT INTO construction_stock_movements (material_id, change_qty, balance_after, reason, reference_quote_id)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (mid, req, new_bal, f"Restocked from Cancelled Quote {quote['quote_number']}", quote_id)
                    )
            restocked = True

        cur.execute(
            "UPDATE construction_quotes SET status = 'cancelled', inventory_deducted = 0 WHERE id = ?",
            (quote_id,)
        )
        conn.commit()
        return {
            "success": True,
            "restocked": restocked,
            "message": (
                f"Quotation {quote['quote_number']} cancelled and deducted materials returned to inventory."
                if restocked
                else f"Quotation {quote['quote_number']} cancelled."
            )
        }
    except HTTPException:
        conn.rollback()
        raise
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()


@router.delete("/quotes/{quote_id}")
def delete_quote(quote_id: int):
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute("SELECT status, inventory_deducted FROM construction_quotes WHERE id = ?", (quote_id,))
        quote = cur.fetchone()
        if not quote:
            raise HTTPException(status_code=404, detail="Quotation not found.")
        if quote["status"] == "fulfilled" and quote["inventory_deducted"]:
            raise HTTPException(
                status_code=400,
                detail="Cancel this fulfilled quotation first so deducted materials are properly restocked before deleting."
            )
        cur.execute("DELETE FROM construction_quotes WHERE id = ?", (quote_id,))
        conn.commit()
        return {"success": True, "message": "Quotation deleted."}
    finally:
        conn.close()


# --- STOCK MOVEMENTS AUDIT LOG ---
@router.get("/movements")
def list_stock_movements(limit: int = 100):
    safe_limit = max(1, min(limit, 500))
    conn = _get_db()
    try:
        cur = conn.cursor()
        cur.execute(
            """
            SELECT sm.*, m.sku, m.name AS material_name, m.unit
            FROM construction_stock_movements sm
            JOIN construction_materials m ON m.id = sm.material_id
            ORDER BY sm.id DESC
            LIMIT ?
            """,
            (safe_limit,)
        )
        return [dict(r) for r in cur.fetchall()]
    finally:
        conn.close()
