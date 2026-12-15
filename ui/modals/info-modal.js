window.showInfoModal = function() {
    const paperEl = document.getElementById('paper');
    const isCMYK = !!(paperEl && paperEl.classList.contains('cmyk-mode'));

    const html = `
    <div class="op-info-modal-grid">
        <!-- Commercial Print Settings -->
        <div class="op-info-card">
            <div class="op-info-card-icon op-info-icon-theme">
                <i class="fas fa-palette"></i>
            </div>
            <div class="op-info-card-body">
                <h3>Commercial Print Settings</h3>
                <p>
                    If you are sending this document to a professional printing service, they may require the CMYK color model. Switching to CMYK will apply a soft-proof filter that simulates how your document will look when printed with physical ink (which has a narrower color gamut than a screen).
                </p>
                <div class="op-info-radio-row">
                    <label>
                        <input type="radio" name="colorModel" value="RGB" ${!isCMYK ? 'checked' : ''} onchange="toggleColorModel('RGB')">
                        RGB (Digital Display)
                    </label>
                    <label>
                        <input type="radio" name="colorModel" value="CMYK" ${isCMYK ? 'checked' : ''} onchange="toggleColorModel('CMYK')">
                        CMYK (Commercial Print)
                    </label>
                </div>
            </div>
        </div>

        <!-- Design Checker -->
        <div class="op-info-card">
            <div class="op-info-card-icon op-info-icon-rose">
                <i class="fas fa-stethoscope"></i>
            </div>
            <div class="op-info-card-body">
                <h3>Design Checker</h3>
                <p>
                    Open the live all-page Preflight sidebar to scan every page before printing or exporting. Catches text overflow (including shapes and tables), broken or low-DPI raster images, and elements clipped at page edges.
                </p>
                <button type="button" class="op-inspector-primary-btn" onclick="runDesignChecker()">
                    <i class="fas fa-search"></i> Run Design Checker
                </button>
            </div>
        </div>

        <!-- Inspect Document -->
        <div class="op-info-card">
            <div class="op-info-card-icon op-info-icon-teal">
                <i class="fas fa-search-plus"></i>
            </div>
            <div class="op-info-card-body">
                <h3>Inspect Document</h3>
                <p>
                    Check the document for hidden properties or personal information before sharing it with others. The inspector will find and help you remove document metadata, off-canvas elements, and empty text boxes.
                </p>
                <button type="button" class="op-inspector-primary-btn" onclick="showDocumentInspectorModal()">
                    Inspect Document
                </button>
            </div>
        </div>
    </div>
    `;

    if (typeof DialogSystem !== 'undefined') {
        DialogSystem.show('Document Info', html, null, true);
    }
};
