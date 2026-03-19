// =============================================================
// app.js — HIGH-PRECISION COMPUTER VISION ENGINE
// =============================================================

window.onerror = function (message, source, lineno, colno, error) {
    alert(`ERROR\n${message}\nLine: ${lineno}`);
    return true;
};

// ─── UI ELEMENTS ─────────────────────────────────────────────
const nativeScanButton  = document.getElementById('nativeScanButton');
const tableContainer    = document.getElementById('tableContainer');
const statusText        = document.getElementById('statusText');
const copyBtn           = document.getElementById('copyBtn');
const clearBtn          = document.getElementById('clearBtn');
const exportBtn         = document.getElementById('exportBtn');
const retryOCRBtn       = document.getElementById('retryOCRBtn');

const mainUI          = document.getElementById('mainUI');
const cropUI          = document.getElementById('cropUI');
const cropInner       = document.getElementById('cropInner');
const cropCanvas      = document.getElementById('cropCanvas');
const polygonOverlay  = document.getElementById('polygonOverlay');
const btnConfirmCrop  = document.getElementById('btnConfirmCrop');
const btnCancelCrop   = document.getElementById('btnCancelCrop');
const btnUndoCrop     = document.getElementById('btnUndoCrop');
const btnRedoCrop     = document.getElementById('btnRedoCrop');
const btnRotateCW     = document.getElementById('btnRotateCW');
const btnRotateCCW    = document.getElementById('btnRotateCCW');

// SKEW & ZOOM UI
const skewPanel       = document.getElementById('skewPanel');
const skewSlider      = document.getElementById('skewSlider');
const skewValueLabel  = document.getElementById('skewValueLabel');
const btnAngleMinus   = document.getElementById('btnAngleMinus');
const btnAnglePlus    = document.getElementById('btnAnglePlus');

const zoomSlider      = document.getElementById('zoomSlider');
const zoomValueLabel  = document.getElementById('zoomValueLabel');
const btnZoomMinus    = document.getElementById('btnZoomMinus');
const btnZoomPlus     = document.getElementById('btnZoomPlus');

const gridUI          = document.getElementById('gridUI');
const gridImage       = document.getElementById('gridImage');
const gridLinesArea   = document.getElementById('gridLinesArea');
const btnAddImageCol  = document.getElementById('btnAddImageCol');
const btnConfirmGrid  = document.getElementById('btnConfirmGrid');
const btnBackToCrop   = document.getElementById('btnBackToCrop');
const colHeaderBar    = document.getElementById('colHeaderBar');
const btnUndoGrid     = document.getElementById('btnUndoGrid');
const btnRedoGrid     = document.getElementById('btnRedoGrid');

const sliceUI         = document.getElementById('sliceUI');
let sliceCanvasEl     = document.getElementById('sliceCanvas');
const btnConfirmSlice = document.getElementById('btnConfirmSlice');
const btnResetSlice   = document.getElementById('btnResetSlice');
const btnBackToGrid   = document.getElementById('btnBackToGrid');
const gapSlider       = document.getElementById('gapSlider');
const gapValueLabel   = document.getElementById('gapValue');
const btnUndoSlice    = document.getElementById('btnUndoSlice');
const btnRedoSlice    = document.getElementById('btnRedoSlice');

let saveImageBtn = null;

// ─── STATE ────────────────────────────────────────────────────
let globalParsedRows = [];
let originalImage    = new Image();
let flattenedCanvas  = null;
let stitchedCanvas   = null;
let imageCols        = [];
let stretchedVLines  = [];

let sliceDividers = [];
let sliceGap      = 60;
let sliceScale    = 1;

let skewBaseCanvas = null;
let currentSkewAngle = 0;
let isSkewMode     = false;

let currentScale = 1.0;

let cropCoords    = [
    { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 },
    { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }
];

window.activeCropIndex = -1;
window.colDragState = null;
window.activeSlicePt = null;
window.tableColResizer = null;
window.cropDragStartX = null;
window.cropDragStartY = null;
window.cropStartCoords = null;
window.activeCropMode = null;
window.activeEdgeStr = null;

// NEW: Loupe UI Creation
let precisionLoupe = document.createElement('div');
precisionLoupe.id = 'precisionLoupe';
precisionLoupe.style.cssText = "position:fixed; top:20px; left:50%; transform:translateX(-50%); width:130px; height:130px; border-radius:50%; border:4px solid #fff; box-shadow:0 0 20px rgba(0,0,0,0.6); background:#000; display:none; overflow:hidden; z-index:1000; pointer-events:none;";
let loupeCanvas = document.createElement('canvas');
loupeCanvas.id = 'loupeCanvas';
precisionLoupe.appendChild(loupeCanvas);
document.body.appendChild(precisionLoupe);

// =============================================================
// UNDO / REDO
// =============================================================
let cropHistory   = [];
let cropRedoStack = [];
function snapCrop() { return cropCoords.map(p => ({ x: p.x, y: p.y })); }
function pushCropHistory() { cropHistory.push(snapCrop()); if (cropHistory.length > 40) cropHistory.shift(); cropRedoStack = []; }
function undoCrop() { if (!cropHistory.length) return; cropRedoStack.push(snapCrop()); cropCoords = cropHistory.pop(); updatePointPositions(); }
function redoCrop() { if (!cropRedoStack.length) return; cropHistory.push(snapCrop()); cropCoords = cropRedoStack.pop(); updatePointPositions(); }

let gridHistory   = [];
let gridRedoStack = [];
function snapGrid() { return [...imageCols]; }
function pushGridHistory() { gridHistory.push(snapGrid()); if (gridHistory.length > 40) gridHistory.shift(); gridRedoStack = []; }
function undoGrid() { if (!gridHistory.length) return; gridRedoStack.push(snapGrid()); imageCols = gridHistory.pop(); updateColDisplay(); }
function redoGrid() { if (!gridRedoStack.length) return; gridHistory.push(snapGrid()); imageCols = gridRedoStack.pop(); updateColDisplay(); }

let sliceHistory   = [];
let sliceRedoStack = [];
function snapSlice() { return sliceDividers.map(d => ({ points: d.points.map(p => ({ x: p.x, y: p.y })) })); }
function pushSliceHistory() { sliceHistory.push(snapSlice()); if (sliceHistory.length > 40) sliceHistory.shift(); sliceRedoStack = []; }
function undoSlice() { if (!sliceHistory.length) return; sliceRedoStack.push(snapSlice()); sliceDividers = sliceHistory.pop(); scheduleSlicePreview(); }
function redoSlice() { if (!sliceRedoStack.length) return; sliceHistory.push(snapSlice()); sliceDividers = sliceRedoStack.pop(); scheduleSlicePreview(); }

// ─── LOCAL STORAGE ────────────────────────────────
function saveDataLocally() {
    try { localStorage.setItem('scannedTableData', JSON.stringify(globalParsedRows)); } catch(e) {}
}

function loadDataLocally() {
    let saved = localStorage.getItem('scannedTableData');
    if (saved) {
        try {
            globalParsedRows = JSON.parse(saved);
            if (globalParsedRows.length > 0) {
                renderFinalTextTable();
                statusText.innerText = "Restored previous session.";
            }
        } catch(e) { localStorage.removeItem('scannedTableData'); }
    }
}

// ─── HTML5 NATIVE FILE INPUTS ────────────────────────────────
const hiddenGalleryInput = document.createElement('input');
hiddenGalleryInput.type = 'file';
hiddenGalleryInput.accept = 'image/*';
hiddenGalleryInput.style.display = 'none';
document.body.appendChild(hiddenGalleryInput);

const hiddenCameraInput = document.createElement('input');
hiddenCameraInput.type = 'file';
hiddenCameraInput.accept = 'image/*';
hiddenCameraInput.capture = 'environment';
hiddenCameraInput.style.display = 'none';
document.body.appendChild(hiddenCameraInput);

// ─── LOUPE RENDERING ───
function renderLoupe(xPct, yPct) {
    precisionLoupe.style.display = 'block';
    const lSize = 130;
    const zoom = 2.5;

    loupeCanvas.width = lSize;
    loupeCanvas.height = lSize;
    let lCtx = loupeCanvas.getContext('2d');

    let srcX = xPct * cropCanvas.width;
    let srcY = yPct * cropCanvas.height;

    lCtx.clearRect(0,0, lSize, lSize);
    lCtx.drawImage(
        cropCanvas,
        srcX - (lSize / zoom / 2), srcY - (lSize / zoom / 2),
        lSize / zoom, lSize / zoom,
        0, 0, lSize, lSize
    );

    lCtx.strokeStyle = '#3b82f6';
    lCtx.lineWidth = 2;
    lCtx.beginPath();
    lCtx.moveTo(lSize/2, 0); lCtx.lineTo(lSize/2, lSize);
    lCtx.moveTo(0, lSize/2); lCtx.lineTo(lSize, lSize/2);
    lCtx.stroke();
}

// ─── MASTER POINTER ENGINE ────────────────────────────────────
if(cropInner) {
    cropInner.style.touchAction = 'none';
    cropInner.addEventListener('pointerdown', (e) => {});
}
if(gridLinesArea) gridLinesArea.style.touchAction = 'none';
if(colHeaderBar) colHeaderBar.style.touchAction = 'none';

document.addEventListener('pointermove', handleGlobalMove, { passive: false });
document.addEventListener('touchmove', handleGlobalMove, { passive: false });
document.addEventListener('pointerup', handleGlobalEnd);
document.addEventListener('touchend', handleGlobalEnd);
document.addEventListener('pointercancel', handleGlobalEnd);
document.addEventListener('touchcancel', handleGlobalEnd);

let sliceRAF = null;
function scheduleSlicePreview() {
    if (sliceRAF) cancelAnimationFrame(sliceRAF);
    sliceRAF = requestAnimationFrame(() => { renderSlicePreview(); });
}

function handleGlobalMove(e) {
    let clientX, clientY;
    if (e.touches && e.touches.length > 0) {
        clientX = e.touches[0].clientX; clientY = e.touches[0].clientY;
    } else {
        if (!e.isPrimary && e.pointerType === 'touch') return;
        clientX = e.clientX; clientY = e.clientY;
    }

    if (window.activeCropMode) {
        e.preventDefault();
        let targetRect = cropCanvas.getBoundingClientRect();
        let currentX = (clientX - targetRect.left) / targetRect.width;
        let currentY = (clientY - targetRect.top) / targetRect.height;

        renderLoupe(currentX, currentY);

        if (window.activeCropMode === 'point') {
            cropCoords[window.activeCropIndex] = {
                x: Math.max(0, Math.min(1.0, currentX)),
                y: Math.max(0, Math.min(1.0, currentY))
            };
        }
        else if (window.activeCropMode === 'polygon') {
            let deltaX = currentX - window.cropDragStartX;
            let deltaY = currentY - window.cropDragStartY;

            let minX = Math.min(...window.cropStartCoords.map(p => p.x));
            let maxX = Math.max(...window.cropStartCoords.map(p => p.x));
            let minY = Math.min(...window.cropStartCoords.map(p => p.y));
            let maxY = Math.max(...window.cropStartCoords.map(p => p.y));

            let allowedDeltaX = Math.max(-minX, Math.min(1.0 - maxX, deltaX));
            let allowedDeltaY = Math.max(-minY, Math.min(1.0 - maxY, deltaY));

            for (let i = 0; i < 4; i++) {
                cropCoords[i].x = window.cropStartCoords[i].x + allowedDeltaX;
                cropCoords[i].y = window.cropStartCoords[i].y + allowedDeltaY;
            }
        }
        else if (window.activeCropMode === 'edge') {
            let deltaX = currentX - window.cropDragStartX;
            let deltaY = currentY - window.cropDragStartY;

            if (window.activeEdgeStr === 'N') {
                let maxAllowedY = Math.min(window.cropStartCoords[3].y, window.cropStartCoords[2].y) - 0.05;
                let newY = window.cropStartCoords[0].y + deltaY;
                let clampedY = Math.max(0, Math.min(maxAllowedY, newY));
                let actualDeltaY = clampedY - window.cropStartCoords[0].y;
                cropCoords[0].y = window.cropStartCoords[0].y + actualDeltaY;
                cropCoords[1].y = window.cropStartCoords[1].y + actualDeltaY;
            }
            else if (window.activeEdgeStr === 'S') {
                let minAllowedY = Math.max(window.cropStartCoords[0].y, window.cropStartCoords[1].y) + 0.05;
                let newY = window.cropStartCoords[3].y + deltaY;
                let clampedY = Math.max(minAllowedY, Math.min(1.0, newY));
                let actualDeltaY = clampedY - window.cropStartCoords[3].y;
                cropCoords[3].y = window.cropStartCoords[3].y + actualDeltaY;
                cropCoords[2].y = window.cropStartCoords[2].y + actualDeltaY;
            }
            else if (window.activeEdgeStr === 'W') {
                let maxAllowedX = Math.min(window.cropStartCoords[1].x, window.cropStartCoords[2].x) - 0.05;
                let newX = window.cropStartCoords[0].x + deltaX;
                let clampedX = Math.max(0, Math.min(maxAllowedX, newX));
                let actualDeltaX = clampedX - window.cropStartCoords[0].x;
                cropCoords[0].x = window.cropStartCoords[0].x + actualDeltaX;
                cropCoords[3].x = window.cropStartCoords[3].x + actualDeltaX;
            }
            else if (window.activeEdgeStr === 'E') {
                let minAllowedX = Math.max(window.cropStartCoords[0].x, window.cropStartCoords[3].x) + 0.05;
                let newX = window.cropStartCoords[1].x + deltaX;
                let clampedX = Math.max(minAllowedX, Math.min(1.0, newX));
                let actualDeltaX = clampedX - window.cropStartCoords[1].x;
                cropCoords[1].x = window.cropStartCoords[1].x + actualDeltaX;
                cropCoords[2].x = window.cropStartCoords[2].x + actualDeltaX;
            }
        }
        updatePointPositions();
    }
    else if (window.colDragState) {
        e.preventDefault();
        let diff = ((clientX - window.colDragState.startX) / window.colDragState.tW) * 100;
        let nL   = window.colDragState.startL + diff, nR   = window.colDragState.startR - diff;
        if (nL >= 1.5 && nR >= 1.5) {
            imageCols[window.colDragState.colIdx] = nL; imageCols[window.colDragState.colIdx + 1] = nR;
            updateColDisplay();
        }
    }
    else if (window.activeSlicePt) {
        e.preventDefault();
        let rect = sliceCanvasEl.getBoundingClientRect();
        let cx = clientX - rect.left, cy = clientY - rect.top;
        let W = flattenedCanvas.width, H = flattenedCanvas.height;
        let div = sliceDividers[window.activeSlicePt.divIdx];
        let pi = window.activeSlicePt.ptIdx;
        let isFirst = pi === 0, isLast = pi === div.points.length - 1;

        let srcX = Math.max(0, Math.min(W, cx / sliceScale));
        let srcY = Math.max(0, Math.min(H, cy / sliceScale));
        if (isFirst) srcY = 0;
        if (isLast) srcY = H;
        if (!isFirst && !isLast) srcY = Math.max(div.points[pi - 1].y + 2, Math.min(div.points[pi + 1].y - 2, srcY));

        div.points[pi] = { x: srcX, y: srcY };
        scheduleSlicePreview();
    }
    else if (window.tableColResizer) {
        e.preventDefault();
        window.tableColResizer.colEl.style.width = Math.max(50, window.tableColResizer.startWidth + (clientX - window.tableColResizer.startX)) + 'px';
    }
}

function handleGlobalEnd() {
    if (window.colDragState) { window.colDragState = null; renderOverlayTable(); }
    if (window.tableColResizer) window.tableColResizer.resizer.style.background = 'transparent';
    precisionLoupe.style.display = 'none';
    window.activeCropIndex = -1;
    window.activeSlicePt = null;
    window.tableColResizer = null;
    window.activeCropMode = null;
    window.activeEdgeStr = null;
}

// ─── DEVICE READY ────────────────────────────────────────────
document.addEventListener('deviceready', () => {
    loadDataLocally();

    nativeScanButton.addEventListener('click', startNativeOSScanner);
    hiddenGalleryInput.addEventListener('change', handleFilePick);
    hiddenCameraInput.addEventListener('change', handleFilePick);

    exportBtn.addEventListener('click', exportToCSV);
    retryOCRBtn.addEventListener('click', returnToSliceEditor);

    btnCancelCrop.addEventListener('click', cancelCrop);
    btnBackToCrop.addEventListener('click', goBackToCropPhase);
    btnBackToGrid.addEventListener('click', goBackToGridPhase);

    btnUndoCrop.addEventListener('click', undoCrop);
    btnRedoCrop.addEventListener('click', redoCrop);
    btnRotateCW.addEventListener('click',  () => rotateCropCanvas(90));
    btnRotateCCW.addEventListener('click', () => rotateCropCanvas(-90));

    // ANGLE MATH BUTTONS
    if (skewSlider) skewSlider.addEventListener('input', onSkewSliderInput);
    if (btnAngleMinus) {
        btnAngleMinus.addEventListener('click', () => {
            skewSlider.value = parseFloat(skewSlider.value) - 0.5;
            onSkewSliderInput();
        });
    }
    if (btnAnglePlus) {
        btnAnglePlus.addEventListener('click', () => {
            skewSlider.value = parseFloat(skewSlider.value) + 0.5;
            onSkewSliderInput();
        });
    }

    // ZOOM MATH BUTTONS
    function updateZoom() {
        currentScale = parseFloat(zoomSlider.value);
        if (zoomValueLabel) zoomValueLabel.innerText = currentScale.toFixed(2) + 'x';
        if (skewRAF) cancelAnimationFrame(skewRAF);
        skewRAF = requestAnimationFrame(() => { applySkewToCanvasFromBase(currentSkewAngle); });
    }

    if (zoomSlider) zoomSlider.addEventListener('input', updateZoom);
    if (btnZoomMinus) {
        btnZoomMinus.addEventListener('click', () => {
            zoomSlider.value = parseFloat(zoomSlider.value) - 0.05;
            updateZoom();
        });
    }
    if (btnZoomPlus) {
        btnZoomPlus.addEventListener('click', () => {
            zoomSlider.value = parseFloat(zoomSlider.value) + 0.05;
            updateZoom();
        });
    }

    btnUndoGrid.addEventListener('click', undoGrid);
    btnRedoGrid.addEventListener('click', redoGrid);

    btnUndoSlice.addEventListener('click', undoSlice);
    btnRedoSlice.addEventListener('click', redoSlice);

    btnConfirmCrop.addEventListener('click', applyPerspectiveCrop);
    btnAddImageCol.addEventListener('click', addImageCol);
    btnConfirmGrid.addEventListener('click', initSliceStep);
    btnResetSlice.addEventListener('click', () => { pushSliceHistory(); initSliceDividers(); renderSlicePreview(); });
    btnConfirmSlice.addEventListener('click', confirmSliceAndOCR);

    if (gapSlider) { gapSlider.addEventListener('input', () => { sliceGap = parseInt(gapSlider.value); if (gapValueLabel) gapValueLabel.innerText = sliceGap + 'px'; }); }

    copyBtn.addEventListener('click', () => {
        if (!globalParsedRows.length) return;
        let text = globalParsedRows.map(r => r.join('\t')).join('\n');
        let tmp = document.createElement('textarea');
        tmp.value = text; document.body.appendChild(tmp); tmp.select(); document.execCommand('copy'); document.body.removeChild(tmp);
        statusText.innerText = 'Table copied!'; setTimeout(() => { statusText.innerText = 'Ready.'; }, 2000);
    });

    clearBtn.addEventListener('click', () => {
        globalParsedRows = []; localStorage.removeItem('scannedTableData');
        tableContainer.innerHTML = '<div class="table-placeholder">Data will appear here...</div>';
        if (saveImageBtn) saveImageBtn.style.display = 'none';
        retryOCRBtn.style.display = 'none';
        statusText.innerText = 'Cleared.';
    });
}, false);

// =============================================================
// BACK NAVIGATION FUNCTIONS
// =============================================================
function cancelCrop() {
    if (!isSkewMode && skewBaseCanvas) {
        isSkewMode = true;
        const allPts = ['ptTL','ptTR','ptBR','ptBL', 'ptN', 'ptS', 'ptE', 'ptW', 'ptCenter'].map(id => document.getElementById(id));
        polygonOverlay.style.display = 'none';
        allPts.forEach(pt => { if (pt) pt.style.display = 'none'; });
        skewPanel.style.display = 'flex';
        btnConfirmCrop.innerText = 'Confirm Alignment';
        applySkewToCanvasFromBase(currentSkewAngle);
        statusText.innerText = 'Adjust skew/zoom, then click Confirm.';
        return;
    }

    isSkewMode       = false;
    skewBaseCanvas   = null;
    currentSkewAngle = 0;
    currentScale     = 1.0;
    if (skewPanel)   skewPanel.style.display = 'none';

    const allPts = ['ptTL','ptTR','ptBR','ptBL', 'ptN', 'ptS', 'ptE', 'ptW', 'ptCenter'].map(id => document.getElementById(id));
    allPts.forEach(pt => { if (pt) pt.style.display = ''; });
    if (polygonOverlay) polygonOverlay.style.display = '';

    cropUI.style.display  = 'none';
    mainUI.style.display  = 'block';
    statusText.innerText  = 'Cancelled.';
}

function goBackToCropPhase() {
    gridUI.style.display = 'none';
    cropUI.style.display = 'flex';

    isSkewMode = false;
    if(skewPanel) skewPanel.style.display = 'none';
    if(polygonOverlay) polygonOverlay.style.display = '';

    const allPts = ['ptTL','ptTR','ptBR','ptBL', 'ptN', 'ptS', 'ptE', 'ptW', 'ptCenter'].map(id => document.getElementById(id));
    allPts.forEach(pt => { if (pt) pt.style.display = ''; });

    btnConfirmCrop.innerText = 'Confirm & Flatten';
    updatePointPositions();
    statusText.innerText = 'Step 2: Define Table Borders.';
}

function goBackToGridPhase() {
    sliceUI.style.display = 'none';
    gridUI.style.display = 'flex';
    renderOverlayTable();
    statusText.innerText = 'Step 3: Edit Columns.';
}

// =============================================================
// STEP 1 — HTML5 FILE HANDLER & 2-STEP UI SPLIT
// =============================================================
function handleFilePick(e) {
    if (!e.target.files || e.target.files.length === 0) { statusText.innerText = 'Ready.'; return; }

    let file = e.target.files[0];
    mainUI.style.display = 'none';
    cropUI.style.display = 'flex';
    statusText.innerText = 'Loading image...';

    let blobUrl = window.URL.createObjectURL(file);
    originalImage.onload = function() {
        setupImageForCrop();
        window.URL.revokeObjectURL(blobUrl);
    };
    originalImage.onerror = () => { alert("Load failed. Image format not supported."); cancelCrop(); };
    originalImage.src = blobUrl;
    e.target.value = '';
}

function setupImageForCrop() {
    isSkewMode = true;
    currentSkewAngle = 0;
    currentScale = 1.0;

    if (skewPanel) skewPanel.style.display = 'flex';
    btnConfirmCrop.innerText = 'Confirm Alignment';

    // Reset Sliders
    if (skewSlider) skewSlider.value = 0;
    if (skewValueLabel) skewValueLabel.innerText = '0.0°';
    if (zoomSlider) zoomSlider.value = 1.0;
    if (zoomValueLabel) zoomValueLabel.innerText = '1.0x';

    const allPts = ['ptTL','ptTR','ptBR','ptBL', 'ptN', 'ptS', 'ptE', 'ptW', 'ptCenter'].map(id => document.getElementById(id));
    allPts.forEach(pt => { if (pt) pt.style.display = 'none'; });
    if (polygonOverlay) polygonOverlay.style.display = 'none';

    let maxDim = 1500;
    let scale  = Math.min(1, maxDim / Math.max(originalImage.width, originalImage.height));

    cropCanvas.width  = Math.round(originalImage.width  * scale);
    cropCanvas.height = Math.round(originalImage.height * scale);
    cropCanvas.getContext('2d').drawImage(originalImage, 0, 0, cropCanvas.width, cropCanvas.height);

    skewBaseCanvas = document.createElement('canvas');
    skewBaseCanvas.width = cropCanvas.width;
    skewBaseCanvas.height = cropCanvas.height;
    skewBaseCanvas.getContext('2d').drawImage(cropCanvas, 0, 0);

    statusText.innerText = 'Auto-detecting skew…';

    setTimeout(() => {
        let detectedAngle = autoDetectSkewAngle(skewBaseCanvas);
        currentSkewAngle = -detectedAngle;
        if (Math.abs(currentSkewAngle) < 0.3 || Math.abs(currentSkewAngle) > 20) {
            currentSkewAngle = 0;
        }

        applySkewToCanvasFromBase(currentSkewAngle);

        if (skewSlider && skewValueLabel) {
            skewSlider.value = currentSkewAngle;
            skewValueLabel.innerText = (currentSkewAngle > 0 ? '+' : '') + currentSkewAngle.toFixed(1) + '°';
        }

        statusText.innerText = 'Adjust skew/zoom, then click Confirm.';
    }, 80);
}

// =============================================================
// AUTO DETECT BOUNDS (SWARM RAYCASTING + QUADRILATERAL INTERSECTION)
// =============================================================
function autoDetectTableBounds(sourceCanvas) {
    const TARGET_W = 800;
    let scale = TARGET_W / sourceCanvas.width;
    let sw = TARGET_W;
    let sh = Math.round(sourceCanvas.height * scale);

    let mini = document.createElement('canvas');
    mini.width = sw; mini.height = sh;
    let ctx = mini.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(sourceCanvas, 0, 0, sw, sh);
    let data = ctx.getImageData(0, 0, sw, sh).data;

    let rowBright = new Float32Array(sh);
    let colBright = new Float32Array(sw);
    let rowGrad = new Float32Array(sh);
    let colGrad = new Float32Array(sw);

    let totalLuma = 0; let pixelCount = 0;

    for (let y = 2; y < sh - 2; y++) {
        for (let x = 2; x < sw - 2; x++) {
            let idx = (y * sw + x) * 4;
            if (data[idx + 3] === 0) continue;

            let r = 0, g = 0, b = 0;
            for(let dy = -1; dy <= 1; dy++) {
                for(let dx = -1; dx <= 1; dx++) {
                    let nIdx = ((y + dy) * sw + (x + dx)) * 4;
                    r += data[nIdx]; g += data[nIdx+1]; b += data[nIdx+2];
                }
            }
            let cR = r/9, cG = g/9, cB = b/9;
            let luma = (cR + cG + cB) / 3;

            totalLuma += luma; pixelCount++;
            rowBright[y] += luma; colBright[x] += luma;

            let left  = (y * sw + (x - 1)) * 4;
            let right = (y * sw + (x + 1)) * 4;
            let up    = ((y - 1) * sw + x) * 4;
            let down  = ((y + 1) * sw + x) * 4;

            let lx = Math.abs(data[left]   + data[right]   - (2 * cR)) +
                     Math.abs(data[left+1] + data[right+1] - (2 * cG)) +
                     Math.abs(data[left+2] + data[right+2] - (2 * cB));

            let ly = Math.abs(data[up]   + data[down]   - (2 * cR)) +
                     Math.abs(data[up+1] + data[down+1] - (2 * cG)) +
                     Math.abs(data[up+2] + data[down+2] - (2 * cB));

            if (lx > 15) colGrad[x] += lx;
            if (ly > 15) rowGrad[y] += ly;
        }
    }

    let avgLuma = pixelCount > 0 ? (totalLuma / pixelCount) : 128;
    for (let y = 0; y < sh; y++) rowBright[y] = rowBright[y] / (sw - 4);
    for (let x = 0; x < sw; x++) colBright[x] = colBright[x] / (sh - 4);

    function getGradThresh(arr) {
        let sum = 0, count = 0;
        for(let i=0; i<arr.length; i++) { if(arr[i]>0) { sum+=arr[i]; count++; } }
        return count > 0 ? (sum / count) * 2.0 : 80;
    }
    let rThresh = getGradThresh(rowGrad);
    let cThresh = getGradThresh(colGrad);

    function castRay(start, end, step, brightProfile, gradProfile, gradThresh) {
        let state = 0;
        let fallbackIdx = start;
        for (let i = start; i !== end; i += step) {
            if (state === 0) {
                if (brightProfile[i] > avgLuma * 0.9) { state = 1; fallbackIdx = i; }
            }
            else if (state === 1) {
                if (gradProfile[i] > gradThresh) return i;
                if (brightProfile[i] < avgLuma * 0.6) return i;
            }
        }
        return fallbackIdx;
    }

    function getSwarmMedian(start, end, step, brightProf, gradProf, thresh) {
        let hits = [];
        for(let j = 1; j <= 10; j++) {
            hits.push(castRay(start, end, step, brightProf, gradProf, thresh));
        }
        hits.sort((a, b) => a - b);
        return hits[Math.floor(hits.length / 2)];
    }

    let cy = Math.floor(sh / 2);
    let cx = Math.floor(sw / 2);

    let topY = getSwarmMedian(10, cy, 1, rowBright, rowGrad, rThresh);
    let bottomY = getSwarmMedian(sh - 10, cy, -1, rowBright, rowGrad, rThresh);
    let leftX = getSwarmMedian(10, cx, 1, colBright, colGrad, cThresh);
    let rightX = getSwarmMedian(sw - 10, cx, -1, colBright, colGrad, cThresh);

    let t = Math.max(0.01, (topY / sh) - 0.01);
    let b = Math.min(0.99, (bottomY / sh) + 0.01);
    let l = Math.max(0.01, (leftX / sw) - 0.01);
    let r = Math.min(0.99, (rightX / sw) + 0.01);

    return { l: l, r: r, t: t, b: b };
}

function refineCornersWithGradient(canvas, bounds) {
    let maxDim = 400;
    let scale = Math.min(1.0, maxDim / Math.max(canvas.width, canvas.height));
    let sw = Math.round(canvas.width * scale);
    let sh = Math.round(canvas.height * scale);

    let mini = document.createElement('canvas');
    mini.width = sw; mini.height = sh;
    let ctx = mini.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, sw, sh);
    let data = ctx.getImageData(0, 0, sw, sh).data;

    function snapToGradient(cx, cy) {
        let x = Math.floor(cx * sw);
        let y = Math.floor(cy * sh);
        let searchRadius = 15;
        let bestX = cx, bestY = cy;
        let maxGrad = 0;

        for(let dy = -searchRadius; dy <= searchRadius; dy++) {
            for(let dx = -searchRadius; dx <= searchRadius; dx++) {
                let px = x + dx;
                let py = y + dy;
                if (px <= 0 || px >= sw - 1 || py <= 0 || py >= sh - 1) continue;

                let idx = (py * sw + px) * 4;
                if (data[idx+3] === 0) continue;

                let right = (py * sw + (px + 1)) * 4;
                let down = ((py + 1) * sw + px) * 4;

                let gX = Math.abs(data[idx] - data[right]);
                let gY = Math.abs(data[idx] - data[down]);
                let grad = gX + gY;

                if (grad > maxGrad) {
                    maxGrad = grad;
                    bestX = px / sw;
                    bestY = py / sh;
                }
            }
        }
        return { x: bestX, y: bestY };
    }

    let tl = snapToGradient(bounds.l, bounds.t);
    let tr = snapToGradient(bounds.r, bounds.t);
    let br = snapToGradient(bounds.r, bounds.b);
    let bl = snapToGradient(bounds.l, bounds.b);

    return [tl, tr, br, bl];
}

// =============================================================
// UPGRADED SKEW ENGINE: SOBEL EDGE DETECTOR + CENTER WEIGHTING
// =============================================================
function autoDetectSkewAngle(sourceCanvas) {
    const TARGET_W = 400;
    let scale = TARGET_W / sourceCanvas.width;
    let sw = TARGET_W, sh = Math.round(sourceCanvas.height * scale);

    let mini = document.createElement('canvas');
    mini.width = sw; mini.height = sh;
    let ctx = mini.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(sourceCanvas, 0, 0, sw, sh);
    let data = ctx.getImageData(0, 0, sw, sh).data;

    const startTheta = 70, endTheta = 110;
    const maxRho = Math.sqrt(sw * sw + sh * sh);
    const rhoInt = Math.round(maxRho);
    const accumulator = new Uint32Array((endTheta - startTheta) * (rhoInt * 2));

    let cx = sw / 2;
    let cy = sh / 2;
    let maxDist = Math.sqrt(cx * cx + cy * cy);

    let luma = new Uint8Array(sw * sh);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
        luma[j] = (data[i] + data[i+1] + data[i+2]) / 3;
    }

    for (let y = 1; y < sh - 1; y++) {
        for (let x = 1; x < sw - 1; x++) {
            let tl = luma[(y-1)*sw + (x-1)], tc = luma[(y-1)*sw + x], tr = luma[(y-1)*sw + (x+1)];
            let ml = luma[y*sw + (x-1)],                              mr = luma[y*sw + (x+1)];
            let bl = luma[(y+1)*sw + (x-1)], bc = luma[(y+1)*sw + x], br = luma[(y+1)*sw + (x+1)];

            let gx = (tr + 2*mr + br) - (tl + 2*ml + bl);
            let gy = (bl + 2*bc + br) - (tl + 2*tc + tr);
            let mag = Math.abs(gx) + Math.abs(gy);

            if (mag > 150) {
                let distToCenter = Math.sqrt(Math.pow(x - cx, 2) + Math.pow(y - cy, 2));
                let weight = Math.max(1, Math.round(5 * (1 - (distToCenter / maxDist))));

                for (let t = startTheta; t < endTheta; t++) {
                    let rad = (t * Math.PI) / 180;
                    let rho = Math.round(x * Math.cos(rad) + y * Math.sin(rad));
                    accumulator[(t - startTheta) * (rhoInt * 2) + (rho + rhoInt)] += weight;
                }
            }
        }
    }

    let maxVotes = 0, bestTheta = 90;
    for (let i = 0; i < accumulator.length; i++) {
        if (accumulator[i] > maxVotes) {
            maxVotes = accumulator[i];
            bestTheta = startTheta + Math.floor(i / (rhoInt * 2));
        }
    }
    return bestTheta - 90;
}

function applySkewToCanvasFromBase(angleDeg) {
    if (!skewBaseCanvas) return;

    let rad = (angleDeg * Math.PI) / 180;
    let cw  = skewBaseCanvas.width, ch  = skewBaseCanvas.height;
    let ac  = Math.abs(Math.cos(rad)), as_ = Math.abs(Math.sin(rad));

    let newW = Math.round(cw * ac + ch * as_);
    let newH = Math.round(cw * as_ + ch * ac);

    cropCanvas.width  = newW; cropCanvas.height = newH;
    let ctx = cropCanvas.getContext('2d');

    ctx.clearRect(0, 0, newW, newH);

    ctx.translate(newW / 2, newH / 2);
    ctx.rotate(rad);
    ctx.scale(currentScale, currentScale);

    ctx.drawImage(skewBaseCanvas, -cw / 2, -ch / 2);

    if (isSkewMode) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.strokeStyle = 'rgba(59, 130, 246, 0.4)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 1; i < 15; i++) {
            let x = (newW / 15) * i;
            ctx.moveTo(x, 0); ctx.lineTo(x, newH);
        }
        for (let j = 1; j < 15; j++) {
            let y = (newH / 15) * j;
            ctx.moveTo(0, y); ctx.lineTo(newW, y);
        }
        ctx.stroke();
    }
}

let skewRAF = null;
function onSkewSliderInput() {
    currentSkewAngle = parseFloat(skewSlider.value);
    skewValueLabel.innerText = (currentSkewAngle > 0 ? '+' : '') + currentSkewAngle.toFixed(1) + '°';

    if (skewRAF) cancelAnimationFrame(skewRAF);
    skewRAF = requestAnimationFrame(() => { applySkewToCanvasFromBase(currentSkewAngle); });
}

// =============================================================
// ROTATE CROP CANVAS
// =============================================================
function rotateCropCanvas(degrees) {
    pushCropHistory();

    if (skewBaseCanvas) {
        let oldW = skewBaseCanvas.width, oldH = skewBaseCanvas.height;
        let tmpBase = document.createElement('canvas');
        tmpBase.width = oldH; tmpBase.height = oldW;
        let ctxB = tmpBase.getContext('2d');
        ctxB.translate(oldH / 2, oldW / 2);
        ctxB.rotate((degrees * Math.PI) / 180);
        ctxB.drawImage(skewBaseCanvas, -oldW / 2, -oldH / 2);

        skewBaseCanvas.width = oldH; skewBaseCanvas.height = oldW;
        skewBaseCanvas.getContext('2d').drawImage(tmpBase, 0, 0);
    }

    applySkewToCanvasFromBase(currentSkewAngle);

    cropCoords = cropCoords.map(p => {
        if (degrees === 90) return { x: 1 - p.y, y: p.x };
        else return { x: p.y, y: 1 - p.x };
    });

    updatePointPositions();
}

// =============================================================
// STEP 2 — ADVANCED CROP UI & PHYSICS DRAG ENGINE
// =============================================================
function setupDraggablePoints() {
    const ids = ['ptTL', 'ptTR', 'ptBR', 'ptBL'];
    let inner = document.getElementById('cropInner');
    if (!inner) return;

    if (!document.getElementById('ptN')) {
        const edges = ['N', 'S', 'E', 'W'];
        edges.forEach(e => {
            let el = document.createElement('div');
            el.id = 'pt' + e;
            el.className = 'crop-point edge-handle';
            inner.appendChild(el);

            el.style.cssText = "position:absolute; width:24px; height:24px; background:#f59e0b; border:2px solid #fff; border-radius:8px; margin-left:-12px; margin-top:-12px; z-index:20; touch-action:none;";
        });
    }

    if (!document.getElementById('ptCenter')) {
        let centerEl = document.createElement('div');
        centerEl.id = 'ptCenter';
        centerEl.className = 'crop-point edge-handle';
        centerEl.style.cssText = "position:absolute; width:44px; height:44px; background:rgba(37, 99, 235, 0.5); border:2px dashed #fff; border-radius:50%; margin-left:-22px; margin-top:-22px; z-index:20; touch-action:none; display:flex; justify-content:center; align-items:center; color:white; font-size:24px; cursor:move;";
        centerEl.innerHTML = "✥";
        inner.appendChild(centerEl);
    }

    if (polygonOverlay) {
        polygonOverlay.style.pointerEvents = 'none';
        polygonOverlay.onpointerdown = null;
        polygonOverlay.ontouchstart = null;
    }

    function initDrag(e, mode, indexOrEdge) {
        e.preventDefault();
        e.stopPropagation();

        if (e.pointerId && e.target.setPointerCapture) {
            e.target.setPointerCapture(e.pointerId);
        }
        pushCropHistory();

        let clientX = e.touches && e.touches.length > 0 ? e.touches[0].clientX : e.clientX;
        let clientY = e.touches && e.touches.length > 0 ? e.touches[0].clientY : e.clientY;

        let targetRect = cropCanvas.getBoundingClientRect();
        window.cropDragStartX = (clientX - targetRect.left) / targetRect.width;
        window.cropDragStartY = (clientY - targetRect.top) / targetRect.height;
        window.cropStartCoords = JSON.parse(JSON.stringify(cropCoords));

        window.activeCropMode = mode;
        if (mode === 'point') window.activeCropIndex = indexOrEdge;
        if (mode === 'edge') window.activeEdgeStr = indexOrEdge;
    }

    ids.forEach((id, index) => {
        let pt = document.getElementById(id);
        if (pt) {
            pt.onpointerdown = (e) => initDrag(e, 'point', index);
            pt.ontouchstart = (e) => initDrag(e, 'point', index);
        }
    });

    ['N', 'S', 'E', 'W'].forEach((dir) => {
        let pt = document.getElementById('pt' + dir);
        if (pt) {
            pt.onpointerdown = (e) => initDrag(e, 'edge', dir);
            pt.ontouchstart = (e) => initDrag(e, 'edge', dir);
        }
    });

    let ptCenter = document.getElementById('ptCenter');
    if (ptCenter) {
        ptCenter.onpointerdown = (e) => initDrag(e, 'polygon', null);
        ptCenter.ontouchstart = (e) => initDrag(e, 'polygon', null);
    }
}

function getSortedPoints(pts) {
    let cx = pts.reduce((sum, p) => sum + p.x, 0) / 4;
    let cy = pts.reduce((sum, p) => sum + p.y, 0) / 4;
    return [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
}

function updatePointPositions() {
    const ids = ['ptTL', 'ptTR', 'ptBR', 'ptBL'];
    const pts  = ids.map(id => document.getElementById(id));
    let inner = document.getElementById('cropInner');
    if (!pts[0] || !inner || !cropCanvas) return;

    let cw = cropCanvas.offsetWidth;
    let ch = cropCanvas.offsetHeight;

    pts.forEach((pt, i) => {
        pt.style.left = (cropCoords[i].x * cw)  + 'px';
        pt.style.top  = (cropCoords[i].y * ch) + 'px';
    });

    const edgeMap = {
        'N': [(cropCoords[0].x + cropCoords[1].x) / 2, (cropCoords[0].y + cropCoords[1].y) / 2],
        'E': [(cropCoords[1].x + cropCoords[2].x) / 2, (cropCoords[1].y + cropCoords[2].y) / 2],
        'S': [(cropCoords[2].x + cropCoords[3].x) / 2, (cropCoords[2].y + cropCoords[3].y) / 2],
        'W': [(cropCoords[3].x + cropCoords[0].x) / 2, (cropCoords[3].y + cropCoords[0].y) / 2]
    };

    for (let dir in edgeMap) {
        let ePt = document.getElementById('pt' + dir);
        if (ePt) {
            ePt.style.left = (edgeMap[dir][0] * cw) + 'px';
            ePt.style.top = (edgeMap[dir][1] * ch) + 'px';
        }
    }

    let ptCenter = document.getElementById('ptCenter');
    if (ptCenter) {
        let cx = (cropCoords[0].x + cropCoords[1].x + cropCoords[2].x + cropCoords[3].x) / 4;
        let cy = (cropCoords[0].y + cropCoords[1].y + cropCoords[2].y + cropCoords[3].y) / 4;
        ptCenter.style.left = (cx * cw) + 'px';
        ptCenter.style.top = (cy * ch) + 'px';
    }

    let sorted = getSortedPoints(cropCoords);
    polygonOverlay.innerHTML = `<polygon points="${sorted[0].x * cw},${sorted[0].y * ch} ${sorted[1].x * cw},${sorted[1].y * ch} ${sorted[2].x * cw},${sorted[2].y * ch} ${sorted[3].x * cw},${sorted[3].y * ch}" style="fill:rgba(37,99,235,0.2);stroke:#2563eb;stroke-width:2; pointer-events:none;"/>`;
}

// =============================================================
// STEP 3 — PURE-JS PERSPECTIVE WARP & PHASE MANAGER
// =============================================================
function gaussianElimination(A, b) {
    let n = b.length; let M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
        let maxRow = col;
        for (let row = col + 1; row < n; row++) { if (Math.abs(M[row][col]) > Math.abs(M[maxRow][col])) maxRow = row; }
        [M[col], M[maxRow]] = [M[maxRow], M[col]];
        if (Math.abs(M[col][col]) < 1e-10) continue;
        for (let row = col + 1; row < n; row++) {
            let f = M[row][col] / M[col][col];
            for (let j = col; j <= n; j++) M[row][j] -= f * M[col][j];
        }
    }
    let x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
        x[i] = M[i][n] / M[i][i];
        for (let j = i - 1; j >= 0; j--) M[j][n] -= M[j][i] * x[i];
    }
    return x;
}

function computeHomography(srcPts, dstPts) {
    let A = [], bVec = [];
    for (let i = 0; i < 4; i++) {
        let sx = srcPts[i].x, sy = srcPts[i].y, dx = dstPts[i].x, dy = dstPts[i].y;
        A.push([sx, sy, 1,  0,  0, 0, -sx * dx, -sy * dx]); bVec.push(dx);
        A.push([ 0,  0, 0, sx, sy, 1, -sx * dy, -sy * dy]); bVec.push(dy);
    }
    let h = gaussianElimination(A, bVec);
    return [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1.0]];
}

function applyH(H, px, py) {
    let w = H[2][0] * px + H[2][1] * py + H[2][2];
    return { x: (H[0][0] * px + H[0][1] * py + H[0][2]) / w, y: (H[1][0] * px + H[1][1] * py + H[1][2]) / w };
}

function warpPerspectiveCanvas(srcCanvas, H_inv, outW, outH) {
    let sw = srcCanvas.width, sh = srcCanvas.height;
    let srcCtx  = srcCanvas.getContext('2d', { willReadFrequently: true });
    let srcData = srcCtx.getImageData(0, 0, sw, sh).data;
    let outData = new Uint8ClampedArray(outW * outH * 4);

    for (let y = 0; y < outH; y++) {
        for (let x = 0; x < outW; x++) {
            let sp = applyH(H_inv, x, y);
            let sx = sp.x, sy = sp.y;

            let outIdx = (y * outW + x) * 4;

            if (sx < 0 || sy < 0 || sx > sw || sy > sh) {
                outData[outIdx] = outData[outIdx+1] = outData[outIdx+2] = outData[outIdx+3] = 0;
                continue;
            }

            let x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
            let y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
            let x1 = Math.min(sw - 1, x0 + 1);
            let y1 = Math.min(sh - 1, y0 + 1);

            let fx = sx - x0, fy = sy - y0;

            for (let c = 0; c < 3; c++) {
                let v00 = srcData[(y0 * sw + x0) * 4 + c];
                let v10 = srcData[(y0 * sw + x1) * 4 + c];
                let v01 = srcData[(y1 * sw + x0) * 4 + c];
                let v11 = srcData[(y1 * sw + x1) * 4 + c];

                let val = (v00 * (1 - fx) * (1 - fy)) +
                          (v10 * fx * (1 - fy)) +
                          (v01 * (1 - fx) * fy) +
                          (v11 * fx * fy);

                outData[outIdx + c] = val;
            }
            outData[outIdx + 3] = 255;
        }
    }
    let outCanvas = document.createElement('canvas'); outCanvas.width  = outW; outCanvas.height = outH;
    outCanvas.getContext('2d').putImageData(new ImageData(outData, outW, outH), 0, 0);
    return outCanvas;
}

function applyMagicWhiteboardFilter(canvas) {
    let w = canvas.width, h = canvas.height;
    let ctx = canvas.getContext('2d', { willReadFrequently: true });

    let scale = 40 / w, smW = 40, smH = Math.max(1, Math.floor(h * scale));
    let smallCanvas = document.createElement('canvas'); smallCanvas.width = smW; smallCanvas.height = smH;
    let smallCtx = smallCanvas.getContext('2d', { willReadFrequently: true });
    smallCtx.drawImage(canvas, 0, 0, smW, smH);

    let smData = smallCtx.getImageData(0, 0, smW, smH), smD = smData.data;
    let blurred = new Uint8ClampedArray(smD.length);
    for (let y = 0; y < smH; y++) {
        for (let x = 0; x < smW; x++) {
            let r=0, g=0, b=0, count=0;
            for (let dy=-1; dy<=1; dy++) {
                for (let dx=-1; dx<=1; dx++) {
                    let nx = x+dx, ny = y+dy;
                    if (nx>=0 && nx<smW && ny>=0 && ny<smH) {
                        let idx = (ny*smW + nx)*4;
                        r+=smD[idx]; g+=smD[idx+1]; b+=smD[idx+2]; count++;
                    }
                }
            }
            let idx = (y*smW + x)*4;
            blurred[idx] = r/count; blurred[idx+1] = g/count; blurred[idx+2] = b/count; blurred[idx+3] = 255;
        }
    }
    smallCtx.putImageData(new ImageData(blurred, smW, smH), 0, 0);

    let mapCanvas = document.createElement('canvas'); mapCanvas.width = w; mapCanvas.height = h;
    let mapCtx = mapCanvas.getContext('2d', { willReadFrequently: true });
    mapCtx.imageSmoothingEnabled = true; mapCtx.imageSmoothingQuality = 'high';
    mapCtx.drawImage(smallCanvas, 0, 0, w, h);

    let originalData = ctx.getImageData(0, 0, w, h), d = originalData.data;
    let mapData = mapCtx.getImageData(0, 0, w, h).data;

    for (let i = 0; i < d.length; i += 4) {
        for (let c = 0; c < 3; c++) {
            let origP = d[i+c], mapP = mapData[i+c];
            let val = (origP / (mapP + 1)) * 255;
            val = val > 240 ? 255 : val;
            d[i+c] = Math.min(255, Math.max(0, val));
        }
    }
    ctx.putImageData(originalData, 0, 0);
    return canvas;
}

function applyPerspectiveCrop() {
    if (isSkewMode) {
        btnConfirmCrop.disabled  = true;
        btnConfirmCrop.innerText = 'Processing...';
        statusText.innerText = 'Step 2: Finding table...';

        setTimeout(() => {
            try {
                isSkewMode = false;
                applySkewToCanvasFromBase(currentSkewAngle);

                skewBaseCanvas.width = cropCanvas.width;
                skewBaseCanvas.height = cropCanvas.height;
                skewBaseCanvas.getContext('2d').drawImage(cropCanvas, 0, 0);

                currentSkewAngle = 0;
                currentScale = 1.0;
                if(skewSlider) skewSlider.value = 0;
                if(skewValueLabel) skewValueLabel.innerText = '0.0°';
                if(zoomSlider) zoomSlider.value = 1.0;
                if(zoomValueLabel) zoomValueLabel.innerText = '1.0x';

                let autoBounds = autoDetectTableBounds(cropCanvas);
                if (autoBounds) {
                    let snappedCoords = refineCornersWithGradient(cropCanvas, autoBounds);
                    cropCoords = [
                        { x: snappedCoords[0].x, y: snappedCoords[0].y },
                        { x: snappedCoords[1].x, y: snappedCoords[1].y },
                        { x: snappedCoords[2].x, y: snappedCoords[2].y },
                        { x: snappedCoords[3].x, y: snappedCoords[3].y }
                    ];
                } else {
                    cropCoords = [
                        { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 },
                        { x: 0.9, y: 0.9 }, { x: 0.1, y: 0.9 }
                    ];
                }

                skewPanel.style.display = 'none';
                polygonOverlay.style.display = '';
                const allPts = ['ptTL','ptTR','ptBR','ptBL', 'ptN', 'ptS', 'ptE', 'ptW', 'ptCenter'].map(id => document.getElementById(id));
                allPts.forEach(pt => { if (pt) pt.style.display = ''; });

                setupDraggablePoints();
                updatePointPositions();

                btnConfirmCrop.disabled = false;
                btnConfirmCrop.innerText = 'Confirm & Flatten';
                statusText.innerText = 'Step 2: Define Table Borders.';
            } catch (err) {
                alert('Crop Init Error: ' + err.message);
                btnConfirmCrop.disabled = false;
                btnConfirmCrop.innerText = 'Confirm Alignment';
            }
        }, 50);
        return;
    }

    btnConfirmCrop.disabled  = true;
    btnConfirmCrop.innerText = 'Processing...';
    statusText.innerText = 'Flattening...';

    setTimeout(() => {
        try {
            let cw = cropCanvas.width, ch = cropCanvas.height;
            let sorted = getSortedPoints(cropCoords);
            let srcPts = sorted.map(c => ({ x: c.x * cw, y: c.y * ch }));
            let [tl, tr, br, bl] = srcPts;

            let outW = Math.round(Math.max(Math.hypot(tr.x - tl.x, tr.y - tl.y), Math.hypot(br.x - bl.x, br.y - bl.y)));
            let outH = Math.round(Math.max(Math.hypot(bl.x - tl.x, bl.y - tl.y), Math.hypot(br.x - tr.x, br.y - tr.y)));

            let maxDim = 1200;
            if (outW > maxDim || outH > maxDim) {
                let s = maxDim / Math.max(outW, outH); outW = Math.round(outW * s); outH = Math.round(outH * s);
            }

            let dstPts = [{ x: 0, y: 0 }, { x: outW, y: 0 }, { x: outW, y: outH }, { x: 0, y: outH }];
            flattenedCanvas = warpPerspectiveCanvas(cropCanvas, computeHomography(dstPts, srcPts), outW, outH);

            applyMagicWhiteboardFilter(flattenedCanvas);

            btnConfirmCrop.disabled  = false; btnConfirmCrop.innerText = 'Confirm & Flatten';
            gridHistory = []; gridRedoStack = [];
            showGridUI(flattenedCanvas);

        } catch (err) { alert('Crop error: ' + err.message); btnConfirmCrop.disabled = false; btnConfirmCrop.innerText = 'Confirm & Flatten'; }
    }, 50);
}

function showGridUI(sourceCanvas) {
    let cuts = getAutoVerticalCutsFast(sourceCanvas);
    let boundaries = [0, ...cuts, sourceCanvas.width];
    imageCols = [];
    for (let i = 0; i < boundaries.length - 1; i++) {
        let colWidthPct = ((boundaries[i + 1] - boundaries[i]) / sourceCanvas.width) * 100;
        if (!isNaN(colWidthPct) && colWidthPct > 0) {
            imageCols.push(colWidthPct);
        }
    }
    if (imageCols.length === 0) imageCols = [100];

    gridImage.src = '';
    gridLinesArea.innerHTML = '';
    colHeaderBar.innerHTML  = '';

    gridImage.onload = function () {
        cropUI.style.display = 'none';
        gridUI.style.display = 'flex';
        renderOverlayTable();
        gridImage.onload = null;
    };

    gridImage.src = sourceCanvas.toDataURL('image/jpeg', 0.92);
}

function getAutoVerticalCutsFast(sourceCanvas) {
    let miniW = Math.min(600, sourceCanvas.width);
    let scale = miniW / sourceCanvas.width;
    let miniH = Math.floor(sourceCanvas.height * scale);

    let mini = document.createElement('canvas');
    mini.width = miniW; mini.height = miniH;
    let ctx = mini.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = 'white'; ctx.fillRect(0, 0, miniW, miniH);
    ctx.drawImage(sourceCanvas, 0, 0, miniW, miniH);

    let data = ctx.getImageData(0, 0, miniW, miniH).data;
    let binaryMap = new Uint8Array(miniW * miniH);
    let rawProj = new Float32Array(miniW);

    for (let y = 0; y < miniH; y++) {
        for (let x = 0; x < miniW; x++) {
            let idx = (y * miniW + x) * 4;
            let currentGray = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;

            let bgSum = 0, bgCount = 0;
            for(let dx = -5; dx <= 5; dx += 5) {
                if(dx === 0 || x + dx < 0 || x + dx >= miniW) continue;
                let nIdx = (y * miniW + (x + dx)) * 4;
                bgSum += (data[nIdx] + data[nIdx + 1] + data[nIdx + 2]) / 3;
                bgCount++;
            }
            let localBg = bgSum / bgCount;
            if (localBg - currentGray > 15) {
                binaryMap[y * miniW + x] = 1;
                rawProj[x]++;
            }
        }
    }

    let sievedMap = new Uint8Array(miniW * miniH);
    let minLineHeight = Math.floor(miniH * 0.20);

    for (let x = 0; x < miniW; x++) {
        let run = 0;
        let startY = 0;
        for (let y = 0; y < miniH; y++) {
            let isInk = binaryMap[y * miniW + x];

            if (!isInk && y < miniH - 1 && binaryMap[(y+1)*miniW+x]) {
                isInk = 1;
            }

            if (isInk) {
                if (run === 0) startY = y;
                run++;
            } else {
                if (run >= minLineHeight) {
                    for (let i = startY; i < y; i++) sievedMap[i * miniW + x] = 1;
                }
                run = 0;
            }
        }
        if (run >= minLineHeight) {
            for (let i = startY; i < miniH; i++) sievedMap[i * miniW + x] = 1;
        }
    }

    let physicalProj = new Float32Array(miniW);
    let maxPhysical = 0;
    for (let x = 0; x < miniW; x++) {
        for (let y = 0; y < miniH; y++) physicalProj[x] += sievedMap[y * miniW + x];
        if (physicalProj[x] > maxPhysical) maxPhysical = physicalProj[x];
    }

    let explicitCuts = [];
    let minColWidth = Math.floor(miniW * 0.03);

    if (maxPhysical > minLineHeight * 0.5) {
        let lastCut = -minColWidth;
        for (let x = 0; x < miniW; x++) {
            if (physicalProj[x] > maxPhysical * 0.3) {
                if (x - lastCut > minColWidth) {
                    let peakX = x;
                    let maxVal = physicalProj[x];
                    for (let scan = x; scan < Math.min(miniW, x + 8); scan++) {
                        if (physicalProj[scan] > maxVal) { maxVal = physicalProj[scan]; peakX = scan; }
                    }
                    explicitCuts.push(peakX);
                    lastCut = peakX;
                    x = peakX + minColWidth - 1;
                }
            }
        }
    }

    let smearedMap = new Uint8Array(miniW * miniH);
    let horizontalSmear = Math.floor(miniW * 0.025);

    for (let y = 0; y < miniH; y++) {
        for (let x = 0; x < miniW; x++) {
            if (binaryMap[y * miniW + x]) {
                let startX = Math.max(0, x - horizontalSmear);
                let endX = Math.min(miniW - 1, x + horizontalSmear);
                for (let sx = startX; sx <= endX; sx++) {
                    smearedMap[y * miniW + sx] = 1;
                }
            }
        }
    }

    let textBlockProj = new Float32Array(miniW);
    let maxTextBlock = 0;
    for (let x = 0; x < miniW; x++) {
        for (let y = 0; y < miniH; y++) textBlockProj[x] += smearedMap[y * miniW + x];
        if (textBlockProj[x] > maxTextBlock) maxTextBlock = textBlockProj[x];
    }

    let implicitCuts = [];
    let valleyThreshold = maxTextBlock * 0.15;
    let inValley = false;
    let valleyStart = 0;

    for (let x = 0; x < miniW; x++) {
        if (textBlockProj[x] <= valleyThreshold) {
            if (!inValley) { inValley = true; valleyStart = x; }
        } else {
            if (inValley) {
                inValley = false;
                let valleyEnd = x - 1;
                if (valleyEnd - valleyStart >= 4) {
                    let bestX = Math.floor((valleyStart + valleyEnd) / 2);
                    let maxRaw = 0;
                    for (let vx = valleyStart; vx <= valleyEnd; vx++) {
                        if (rawProj[vx] > maxRaw) { maxRaw = rawProj[vx]; bestX = vx; }
                    }
                    implicitCuts.push(bestX);
                }
            }
        }
    }
    if (inValley) {
        let valleyEnd = miniW - 1;
        if (valleyEnd - valleyStart >= 4) {
            let bestX = Math.floor((valleyStart + valleyEnd) / 2);
            let maxRaw = 0;
            for (let vx = valleyStart; vx <= valleyEnd; vx++) {
                if (rawProj[vx] > maxRaw) { maxRaw = rawProj[vx]; bestX = vx; }
            }
            implicitCuts.push(bestX);
        }
    }

    let finalCuts = [];
    let allCandidates = [];

    explicitCuts.forEach(x => allCandidates.push({x: x, type: 'explicit'}));

    if (explicitCuts.length > 0) {
        implicitCuts.forEach(ix => {
            let isFarFromExplicit = true;
            for (let ex of explicitCuts) {
                if (Math.abs(ix - ex) < minColWidth) {
                    isFarFromExplicit = false;
                    break;
                }
            }
            if (isFarFromExplicit) allCandidates.push({x: ix, type: 'implicit'});
        });
    } else {
        implicitCuts.forEach(x => allCandidates.push({x: x, type: 'implicit'}));
    }

    allCandidates.sort((a, b) => a.x - b.x);

    let lastFinalX = -minColWidth;
    for (let cand of allCandidates) {
        if (cand.x - lastFinalX >= minColWidth) {
            finalCuts.push(cand.x);
            lastFinalX = cand.x;
        }
    }

    let scaledCuts = finalCuts.map(x => Math.floor(x / scale));
    return scaledCuts.filter(n => !isNaN(n));
}

window.activeDividerIndex = -1;

function renderOverlayTable() {
    renderColHeaders();
    renderColLines();

    if (!document.getElementById('btnDeleteDivider')) {
        let delBtn = document.createElement('button');
        delBtn.id = 'btnDeleteDivider';
        delBtn.innerText = '- Del';
        delBtn.className = 'btn btn-red grid-del-btn';
        delBtn.style.display = 'none';

        let addBtn = document.getElementById('btnAddImageCol');
        if(addBtn) addBtn.parentNode.insertBefore(delBtn, addBtn);

        delBtn.addEventListener('click', () => {
            if (window.activeDividerIndex === -1) return;
            pushGridHistory();
            let idx = window.activeDividerIndex;
            imageCols[idx] += imageCols[idx + 1];
            imageCols.splice(idx + 1, 1);
            setActiveDivider(-1);
            renderOverlayTable();
        });
    }
    setActiveDivider(window.activeDividerIndex);
}

function setActiveDivider(idx) {
    window.activeDividerIndex = idx;
    const thumbs = colHeaderBar.querySelectorAll('.divider-thumb');
    const lines = gridLinesArea.querySelectorAll('.col-line-visible');

    thumbs.forEach((t, i) => i === idx ? t.classList.add('active') : t.classList.remove('active'));
    lines.forEach((l, i) => i === idx ? l.classList.add('active') : l.classList.remove('active'));

    let delBtn = document.getElementById('btnDeleteDivider');
    if (delBtn) delBtn.style.display = (idx !== -1) ? 'block' : 'none';
}

function renderColHeaders() {
    let html = ''; let cumPct = 0;
    for (let i = 0; i < imageCols.length - 1; i++) {
        cumPct += imageCols[i];
        html += `<div class="divider-thumb" data-col="${i}" style="left:${cumPct}%;">
                    <div class="thumb-grip">||</div>
                 </div>`;
    }
    colHeaderBar.innerHTML = html;

    colHeaderBar.querySelectorAll('.divider-thumb').forEach(thumb => {
        thumb.addEventListener('pointerdown', (e) => {
            e.preventDefault(); e.stopPropagation();
            let colIdx = parseInt(thumb.getAttribute('data-col'));
            setActiveDivider(colIdx);
            if(e.pointerId && thumb.setPointerCapture) thumb.setPointerCapture(e.pointerId);
            window.colDragState = { colIdx, startX: e.clientX, startL: imageCols[colIdx], startR: imageCols[colIdx + 1], tW: gridLinesArea.offsetWidth };
        });
    });
}

function renderColLines() {
    let html = ''; let cumPct = 0;
    for (let i = 0; i < imageCols.length - 1; i++) {
        cumPct += imageCols[i];
        html += `<div class="col-line-drag" data-col="${i}" style="left:${cumPct}%;">
                    <div class="col-line-visible"></div>
                 </div>`;
    }
    gridLinesArea.innerHTML = html;

    gridLinesArea.querySelectorAll('.col-line-drag').forEach(line => {
        line.addEventListener('pointerdown', (e) => {
            e.preventDefault(); e.stopPropagation();
            let colIdx = parseInt(line.getAttribute('data-col'));
            setActiveDivider(colIdx);
            if(e.pointerId && line.setPointerCapture) line.setPointerCapture(e.pointerId);
            window.colDragState = { colIdx, startX: e.clientX, startL: imageCols[colIdx], startR: imageCols[colIdx + 1], tW: gridLinesArea.offsetWidth };
        });
    });

    gridLinesArea.addEventListener('pointerdown', (e) => {
        if (e.target === gridLinesArea || e.target.id === 'gridImage') setActiveDivider(-1);
    });
}

function updateColDisplay() {
    const thumbs = colHeaderBar.querySelectorAll('.divider-thumb');
    const lines = gridLinesArea.querySelectorAll('.col-line-drag');
    let cumPct = 0;
    for (let i = 0; i < imageCols.length - 1; i++) {
        cumPct += imageCols[i];
        if (thumbs[i]) thumbs[i].style.left = cumPct + '%';
        if (lines[i]) lines[i].style.left = cumPct + '%';
    }
}

function addImageCol() {
    pushGridHistory();
    if (!imageCols.length) {
        imageCols = [100];
    } else if (window.activeDividerIndex !== -1) {
        let idx = window.activeDividerIndex;
        let half = imageCols[idx + 1] / 2;
        imageCols[idx + 1] = half;
        imageCols.splice(idx + 2, 0, half);
        setActiveDivider(-1);
    } else {
        let maxIdx = 0; let maxW = 0;
        for(let i = 0; i < imageCols.length; i++) {
            if(imageCols[i] > maxW) { maxW = imageCols[i]; maxIdx = i; }
        }
        let half = maxW / 2;
        imageCols[maxIdx] = half;
        imageCols.splice(maxIdx + 1, 0, half);
    }
    renderOverlayTable();
}

function initSliceDividers() {
    let W = flattenedCanvas.width, H = flattenedCanvas.height;
    sliceDividers = []; let cumPct = 0;
    for (let i = 0; i < imageCols.length - 1; i++) {
        cumPct += imageCols[i];
        sliceDividers.push({ points: [{ x: Math.round((cumPct / 100) * W), y: 0 }, { x: Math.round((cumPct / 100) * W), y: H }] });
    }
}

function initSliceStep() {
    initSliceDividers();
    sliceHistory = []; sliceRedoStack = [];
    if(gapSlider) sliceGap = parseInt(gapSlider.value) || 60;
    if(gapValueLabel) gapValueLabel.innerText = sliceGap + 'px';

    gridUI.style.display  = 'none'; sliceUI.style.display = 'flex';
    setTimeout(() => { renderSlicePreview(); attachSliceCanvas(); }, 150);
}

function renderSlicePreview() {
    if (!flattenedCanvas) return;
    let W = flattenedCanvas.width, H = flattenedCanvas.height;
    let maxW = sliceCanvasEl.parentElement.clientWidth - 4, maxH = sliceCanvasEl.parentElement.clientHeight - 4;
    if (maxW <= 0) maxW = window.innerWidth - 40; if (maxH <= 0) maxH = window.innerHeight * 0.6;

    sliceScale = Math.min(maxW / W, maxH / H, 1);
    sliceCanvasEl.width  = Math.round(W * sliceScale); sliceCanvasEl.height = Math.round(H * sliceScale);
    sliceCanvasEl.style.touchAction = 'none';

    let ctx = sliceCanvasEl.getContext('2d');
    ctx.drawImage(flattenedCanvas, 0, 0, sliceCanvasEl.width, sliceCanvasEl.height);

    sliceDividers.forEach(div => {
        ctx.beginPath();
        div.points.forEach((pt, pi) => {
            let cx = pt.x * sliceScale, cy = pt.y * sliceScale;
            pi === 0 ? ctx.moveTo(cx, cy) : ctx.lineTo(cx, cy);
        });
        ctx.strokeStyle = '#3b82f6'; ctx.lineWidth = 2; ctx.setLineDash([6, 3]); ctx.stroke(); ctx.setLineDash([]);

        div.points.forEach((pt, pi) => {
            let isAnchor = (pi === 0 || pi === div.points.length - 1), cx = pt.x * sliceScale, cy = pt.y * sliceScale;
            ctx.beginPath(); ctx.arc(cx, cy, isAnchor ? 7 : 10, 0, Math.PI * 2);
            ctx.fillStyle = isAnchor ? '#60a5fa' : '#f59e0b'; ctx.fill(); ctx.strokeStyle = 'white'; ctx.lineWidth = 2; ctx.stroke();
        });
    });
}

function getDividerXAtY(div, y) {
    let pts = div.points;
    for (let i = 0; i < pts.length - 1; i++) {
        if (y >= pts[i].y && y <= pts[i + 1].y) return pts[i].x + ((y - pts[i].y) / (pts[i + 1].y - pts[i].y)) * (pts[i + 1].x - pts[i].x);
    }
    return y < pts[0].y ? pts[0].x : pts[pts.length - 1].x;
}

function distToSegment(px, py, ax, ay, bx, by) {
    let dx = bx - ax, dy = by - ay, lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - ax, py - ay);
    let t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function attachSliceCanvas() {
    let newCanvas = sliceCanvasEl.cloneNode(true);
    sliceCanvasEl.parentNode.replaceChild(newCanvas, sliceCanvasEl);
    sliceCanvasEl = newCanvas; renderSlicePreview();

    sliceCanvasEl.addEventListener('pointerdown', (e) => {
        e.preventDefault(); sliceCanvasEl.setPointerCapture(e.pointerId);
        let rect = sliceCanvasEl.getBoundingClientRect(), cx = e.clientX - rect.left, cy = e.clientY - rect.top, HIT = 40;

        for (let di = 0; di < sliceDividers.length; di++) {
            let pts = sliceDividers[di].points;
            for (let pi = 0; pi < pts.length; pi++) {
                if (Math.hypot(cx - pts[pi].x * sliceScale, cy - pts[pi].y * sliceScale) < HIT) { pushSliceHistory(); window.activeSlicePt = { divIdx: di, ptIdx: pi }; return; }
            }
        }
        for (let di = 0; di < sliceDividers.length; di++) {
            let pts = sliceDividers[di].points;
            for (let si = 0; si < pts.length - 1; si++) {
                if (distToSegment(cx, cy, pts[si].x * sliceScale, pts[si].y * sliceScale, pts[si+1].x * sliceScale, pts[si+1].y * sliceScale) < HIT) {
                    pushSliceHistory(); pts.splice(si + 1, 0, { x: cx / sliceScale, y: cy / sliceScale });
                    window.activeSlicePt = { divIdx: di, ptIdx: si + 1 }; renderSlicePreview(); return;
                }
            }
        }
    });
}

function buildStitchedForOCR() {
    let W = flattenedCanvas.width, H = flattenedCanvas.height;
    let numCols = imageCols.length, minLx = new Array(numCols).fill(W), maxRx = new Array(numCols).fill(0);

    for (let y = 0; y < H; y++) {
        for (let c = 0; c < numCols; c++) {
            let lx = c === 0 ? 0 : getDividerXAtY(sliceDividers[c - 1], y);
            let rx = c === numCols - 1 ? W : getDividerXAtY(sliceDividers[c], y);
            if (lx < minLx[c]) minLx[c] = lx; if (rx > maxRx[c]) maxRx[c] = rx;
        }
    }

    let colMaxW = new Array(numCols).fill(0);
    for (let c = 0; c < numCols; c++) colMaxW[c] = Math.max(0, Math.ceil(maxRx[c] - minLx[c]));

    let totalW = colMaxW.reduce((s, w) => s + w, 0) + (numCols - 1) * sliceGap;
    let sd = totalW > 2500 ? 2500 / totalW : 1.0;
    let outW = Math.round(totalW * sd), outH = Math.round(H * sd);

    let colDestX = []; let cur = 0;
    for (let c = 0; c < numCols; c++) { colDestX.push(cur); cur += colMaxW[c] + sliceGap; }

    stretchedVLines = [0];
    for (let c = 0; c < numCols - 1; c++) stretchedVLines.push(Math.round((colDestX[c] + colMaxW[c] + sliceGap / 2) * sd));
    stretchedVLines.push(outW);

    let srcCtx = flattenedCanvas.getContext('2d', { willReadFrequently: true });
    let srcPx = srcCtx.getImageData(0, 0, W, H).data;
    let outCanvas = document.createElement('canvas'); outCanvas.width = outW; outCanvas.height = outH;
    let outCtx = outCanvas.getContext('2d'); outCtx.fillStyle = 'white'; outCtx.fillRect(0, 0, outW, outH);
    let outImg = outCtx.getImageData(0, 0, outW, outH), outPx = outImg.data;

    for (let y = 0; y < H; y++) {
        let dy = Math.round(y * sd); if (dy >= outH) continue;
        for (let c = 0; c < numCols; c++) {
            let lx = c === 0 ? 0 : getDividerXAtY(sliceDividers[c - 1], y);
            let rx = c === numCols - 1 ? W : getDividerXAtY(sliceDividers[c], y);
            let startX = Math.max(0, Math.floor(lx)), endX = Math.min(W, Math.ceil(rx));
            if (endX <= startX) continue;
            let dX = colDestX[c];

            for (let x_orig = startX; x_orig < endX; x_orig++) {
                let dx = Math.round((dX + (x_orig - minLx[c])) * sd);
                if (dx < 0 || dx >= outW) continue;
                let si = (y * W + x_orig) * 4, di = (dy * outW + dx) * 4;
                outPx[di] = srcPx[si]; outPx[di+1] = srcPx[si+1]; outPx[di+2] = srcPx[si+2]; outPx[di+3] = 255;
            }
        }
    }
    outCtx.putImageData(outImg, 0, 0); return outCanvas;
}

function runOCROnCanvas(canvas) {
    statusText.innerText = 'Running OCR…';
    let base64 = canvas.toDataURL('image/jpeg', 0.92);

    let uniqueFilename = 'temp_ocr_' + Date.now() + '.jpg';

    saveBase64ToFile(base64, uniqueFilename, cordova.file.cacheDirectory, (uri) => {
        if (retryOCRBtn) { retryOCRBtn.disabled = false; retryOCRBtn.innerText = 'Retry OCR (Same Image)'; }
        if (window.mltext) mltext.getText(uri, onOcrSuccess, onOcrFail);
        else if (window.textocr) textocr.recText(0, uri, onOcrSuccess, onOcrFail);
        else onOcrFail("No OCR Plugin found!");
    });
}

function confirmSliceAndOCR() {
    btnConfirmSlice.innerText = 'Processing…'; btnConfirmSlice.disabled = true; statusText.innerText = 'Slicing image…';

    setTimeout(() => {
        try {
            stitchedCanvas = buildStitchedForOCR();

            sliceUI.style.display = 'none'; mainUI.style.display = 'block';

            btnConfirmSlice.innerText = 'Run OCR'; btnConfirmSlice.disabled = false;
            runOCROnCanvas(stitchedCanvas);
        } catch (e) { alert('Slice error: ' + e.message); btnConfirmSlice.innerText = 'Run OCR'; btnConfirmSlice.disabled = false; }
    }, 100);
}

function returnToSliceEditor() {
    if (!flattenedCanvas) { alert('No scan in progress. Please take a new photo first.'); return; }
    mainUI.style.display  = 'none';
    sliceUI.style.display = 'flex';
    if (gapSlider)     gapSlider.value        = sliceGap;
    if (gapValueLabel) gapValueLabel.innerText = sliceGap + 'px';
    setTimeout(() => { renderSlicePreview(); attachSliceCanvas(); }, 100);
}

function saveBase64ToFile(base64, filename, directory, cb) {
    try {
        let blob = b64toBlob(base64.split(',')[1], 'image/jpeg');
        window.resolveLocalFileSystemURL(directory, (dir) => {
            dir.getFile(filename, { create: true }, (fe) => {
                fe.createWriter((fw) => { fw.onwriteend = () => cb(fe.nativeURL); fw.write(blob); });
            }, (e) => onOcrFail('getFile error: ' + e.code));
        }, (e) => onOcrFail('resolveURL error: ' + e.code));
    } catch (e) { onOcrFail('File save error: ' + e.message); }
}

function b64toBlob(b64Data, contentType = '', sliceSize = 512) {
    const chars = atob(b64Data), arrays = [];
    for (let o = 0; o < chars.length; o += sliceSize) {
        const slice = chars.slice(o, o + sliceSize), nums = new Array(slice.length);
        for (let i = 0; i < slice.length; i++) nums[i] = slice.charCodeAt(i);
        arrays.push(new Uint8Array(nums));
    }
    return new Blob(arrays, { type: contentType });
}

function onOcrSuccess(recognizedText) {
    try {
        if (!recognizedText || !recognizedText.words || !recognizedText.words.wordtext) {
            alert('No text detected. Try adjusting column boundaries.'); statusText.innerText = 'Ready.'; return;
        }
        let textArray = recognizedText.words.wordtext, pointsArray = recognizedText.words.wordpoints, words = [];
        for (let i = 0; i < textArray.length; i++) {
            let pts = pointsArray[i];
            if (textArray[i].trim() && pts) {
                let x = Math.min(pts.x1, pts.x2, pts.x3, pts.x4), y = Math.min(pts.y1, pts.y2, pts.y3, pts.y4);
                let ww = Math.max(pts.x1, pts.x2, pts.x3, pts.x4) - x, hh = Math.max(pts.y1, pts.y2, pts.y3, pts.y4) - y;
                words.push({ text: textArray[i].replace(/[|]/g, '').trim(), centerX: x + ww / 2, centerY: y + hh / 2, h: hh });
            }
        }

        words.sort((a, b) => a.centerY - b.centerY);
        let rows = [];
        if (words.length > 0) {
            let currentRow = [words[0]];
            for (let i = 1; i < words.length; i++) {
                let rowAvgY = currentRow.reduce((s, w) => s + w.centerY, 0) / currentRow.length;
                let rowAvgH = currentRow.reduce((s, w) => s + w.h, 0) / currentRow.length;
                if (Math.abs(words[i].centerY - rowAvgY) < rowAvgH * 0.6) currentRow.push(words[i]);
                else { rows.push(currentRow); currentRow = [words[i]]; }
            }
            rows.push(currentRow);
        }

        let numCols = stretchedVLines.length - 1; globalParsedRows = [];
        rows.forEach(rowWords => {
            rowWords.sort((a, b) => a.centerX - b.centerX);
            let rowData = new Array(numCols).fill('');
            rowWords.forEach(word => {
                let colIndex = 0;
                for (let c = 0; c < numCols; c++) { if (word.centerX >= stretchedVLines[c] && word.centerX < stretchedVLines[c + 1]) { colIndex = c; break; } }
                rowData[colIndex] = rowData[colIndex] ? rowData[colIndex] + ' ' + word.text : word.text;
            });
            globalParsedRows.push(rowData);
        });
        globalParsedRows = globalParsedRows.filter(row => row.some(c => c.trim() !== ''));

        renderFinalTextTable(); statusText.innerText = 'Scan Complete!'; saveDataLocally();
        if (retryOCRBtn) retryOCRBtn.style.display = 'block';
        setTimeout(showSaveImagePrompt, 600);
    } catch (err) { statusText.innerText = 'Error parsing OCR output.'; alert(err.message); }
}

function renderFinalTextTable() {
    if (!globalParsedRows.length) { tableContainer.innerHTML = '<div class="table-placeholder">No data found.</div>'; return; }
    let numCols = globalParsedRows[0].length;
    let html = `<table class="result-table"><colgroup>`;
    for (let col = 0; col < numCols; col++) html += `<col id="col-${col}" style="width:120px;">`;
    html += `<col style="width:60px;"></colgroup><tr>`;
    for (let col = 0; col < numCols; col++) {
        html += `<td class="col-control-cell" style="touch-action: none;">
            <button class="btn-del-col" onclick="deleteTableCol(${col})">Del Col</button>
            <div class="col-resizer" data-col="${col}"></div>
        </td>`;
    }
    html += `<td class="col-control-cell"></td></tr>`;

    globalParsedRows.forEach((row, rowIndex) => {
        html += `<tr>`;
        row.forEach((cell, colIndex) => {
            let safe = cell.replace(/"/g, '&quot;'); let bgClass = cell.trim() === '' ? 'empty-cell-bg' : 'filled-cell-bg';
            html += `<td class="data-td ${bgClass}"><input type="text" value="${safe}" data-row="${rowIndex}" data-col="${colIndex}" class="editable-cell"></td>`;
        });
        html += `<td class="row-control-td"><button class="btn-del-row" onclick="deleteTableRow(${rowIndex})">X</button></td></tr>`;
    });
    html += `</table>`; tableContainer.innerHTML = html;

    document.querySelectorAll('.editable-cell').forEach(input => {
        input.addEventListener('input', (e) => {
            let r = e.target.getAttribute('data-row'), c = e.target.getAttribute('data-col');
            globalParsedRows[r][c] = e.target.value;
            e.target.parentElement.className = e.target.value.trim() ? 'data-td filled-cell-bg' : 'data-td empty-cell-bg';
            saveDataLocally();
        });
    });
    attachTextTableResizers();
}

function attachTextTableResizers() {
    document.querySelectorAll('.col-resizer').forEach(resizer => {
        function startResizer(e) {
            e.preventDefault();
            if (e.pointerId && resizer.setPointerCapture) resizer.setPointerCapture(e.pointerId);
            let ci = resizer.getAttribute('data-col'), colEl = document.getElementById('col-' + ci);
            if (!colEl) return;
            let clientX = e.touches && e.touches.length > 0 ? e.touches[0].clientX : e.clientX;
            window.tableColResizer = { startX: clientX, startWidth: colEl.offsetWidth, colEl, resizer };
            resizer.style.background = 'rgba(59,130,246,0.5)';
        }
        resizer.addEventListener('pointerdown', startResizer);
        resizer.addEventListener('touchstart', startResizer);
    });
}

window.deleteTableCol = function (colIndex) {
    if (confirm('Delete this entire column?')) {
        globalParsedRows.forEach(row => row.splice(colIndex, 1));
        globalParsedRows = globalParsedRows.filter(row => row.some(c => c.trim() !== ''));
        renderFinalTextTable(); saveDataLocally();
    }
};

window.deleteTableRow = function (rowIndex) {
    if (confirm('Delete this row?')) { globalParsedRows.splice(rowIndex, 1); renderFinalTextTable(); saveDataLocally(); }
};

function saveToDownloadsFolder(blob, fileName, isImage) {
    if (window.cordova && cordova.file && cordova.file.externalRootDirectory) {
        let rootPath = cordova.file.externalRootDirectory;
        let folderName = isImage ? "Pictures/" : "Download/";

        window.resolveLocalFileSystemURL(rootPath + folderName, function(dirEntry) {
            dirEntry.getFile(fileName, {create: true, exclusive: false}, function(fileEntry) {
                fileEntry.createWriter(function(fileWriter) {
                    fileWriter.onwriteend = function() {
                        alert("SAVED SUCCESSFULLY!\n\nFolder: " + folderName + "\nFilename: " + fileName);
                        statusText.innerText = "Saved to " + folderName;
                    };
                    fileWriter.onerror = function() { fallbackToShareOrSandbox(blob, fileName); };
                    fileWriter.write(blob);
                }, function() { fallbackToShareOrSandbox(blob, fileName); });
            }, function() { fallbackToShareOrSandbox(blob, fileName); });
        }, function() { fallbackToShareOrSandbox(blob, fileName); });
    } else {
        fallbackToShareOrSandbox(blob, fileName);
    }
}

function fallbackToShareOrSandbox(blob, fileName) {
    let targetDir = (window.cordova && cordova.file) ? (cordova.file.externalDataDirectory || cordova.file.dataDirectory) : null;

    if (targetDir) {
        window.resolveLocalFileSystemURL(targetDir, function(dirEntry) {
            dirEntry.getFile(fileName, {create: true, exclusive: false}, function(fileEntry) {
                fileEntry.createWriter(function(fw) {
                    fw.onwriteend = function() {
                        let path = fileEntry.nativeURL.replace("file://", "");
                        let msg = "Android Security blocked direct Download access.\n\n";
                        msg += "File was saved securely to your App Data folder:\n" + path + "\n\n";
                        msg += "Opening Share Menu to allow you to export it anywhere...";
                        alert(msg);

                        if (window.plugins && window.plugins.socialsharing) {
                            window.plugins.socialsharing.shareWithOptions({
                                message: 'Here is your exported file.',
                                files: [fileEntry.nativeURL]
                            });
                        }
                    };
                    fw.write(blob);
                });
            });
        });
    } else {
        let url = window.URL.createObjectURL(blob);
        let a = document.createElement("a");
        a.style.display = "none"; a.href = url; a.download = fileName;
        document.body.appendChild(a); a.click(); window.URL.revokeObjectURL(url);
    }
}

function exportToCSV() {
    if (!globalParsedRows.length) { alert('Please scan a document first!'); return; }
    statusText.innerText = 'Generating CSV...';

    let csv = globalParsedRows.map(row => row.map(t => `"${t.replace(/"/g, '""')}"`).join(',')).join('\n');
    let fileName = 'Scanned_Table_' + Date.now() + '.csv';
    let blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });

    saveToDownloadsFolder(blob, fileName, false);
}

function showSaveImagePrompt() {
    if (!flattenedCanvas) return;
    if (!saveImageBtn) {
        saveImageBtn = document.createElement('button'); saveImageBtn.className = 'btn btn-gray'; saveImageBtn.innerText = 'Save Processed Image';
        saveImageBtn.style.cssText = 'margin-top:8px; width: 100%; padding: 15px; font-size: 16px; background: #6b7280; color: #fff; border: none; border-radius: 8px; font-weight: bold;';
        saveImageBtn.addEventListener('click', saveProcessedImage); exportBtn.parentNode.insertBefore(saveImageBtn, exportBtn);
    }
    saveImageBtn.style.display = 'block';
}

function saveProcessedImage() {
    if (!flattenedCanvas) return;
    let fileName = 'ScannedDoc_' + Date.now() + '.png';
    let base64 = flattenedCanvas.toDataURL('image/png');
    let blob = b64toBlob(base64.split(',')[1], 'image/png');

    saveToDownloadsFolder(blob, fileName, true);
}

function onOcrFail(message) {
    btnConfirmSlice.disabled  = false; btnConfirmSlice.innerText = 'Run OCR';
    if (retryOCRBtn) { retryOCRBtn.disabled = false; retryOCRBtn.innerText = 'Retry OCR (Same Image)'; }
    alert('OCR Failed: ' + message); statusText.innerText = 'OCR error.';
}

function startNativeOSScanner() {
    if (typeof scan !== 'undefined' && scan.scanDoc) {
        statusText.innerText = 'Opening Native Scanner...';
        scan.scanDoc((imageUri) => {
            mainUI.style.display = 'none';
            statusText.innerText = 'Processing native scan...';
            let img = new Image();
            img.onload = function() {
                flattenedCanvas = document.createElement('canvas');
                let scale = Math.min(1, 1500 / Math.max(img.width, img.height));
                flattenedCanvas.width = Math.round(img.width * scale);
                flattenedCanvas.height = Math.round(img.height * scale);
                let ctx = flattenedCanvas.getContext('2d');
                ctx.drawImage(img, 0, 0, flattenedCanvas.width, flattenedCanvas.height);
                applyMagicWhiteboardFilter(flattenedCanvas);
                gridHistory = []; gridRedoStack = [];
                showGridUI(flattenedCanvas);
                window.URL.revokeObjectURL(img.src);
            };
            img.onerror = () => { alert("Failed to load."); mainUI.style.display = 'block'; };
            img.src = imageUri + '?' + new Date().getTime();
        }, (error) => {
            statusText.innerText = 'Ready to scan.';
        }, { sourceType: 1, fileName: "scan_" + Date.now(), quality: 2.0, returnBase64: false });
    } else {
        hiddenCameraInput.click();
    }
}