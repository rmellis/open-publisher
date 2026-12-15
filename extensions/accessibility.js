(function installInspectionSidebars() {
    const workspace = document.querySelector('.workspace') || document.body;

    document.getElementById('op-a11y-sidebar')?.remove();
    const a11yPanel = document.createElement('div');
    a11yPanel.id = 'op-a11y-sidebar';
    a11yPanel.className = 'sidebar-panel op-sidebar';
    a11yPanel.innerHTML = `<div class="op-sidebar-header">
            <span class="op-sidebar-title">Accessibility Checker</span>
            <div class="op-sidebar-top-btns">
                <button type="button" class="op-sidebar-header-btn op-sidebar-help-btn op-modal-help-btn" title="Document Info &amp; Preflight Help" aria-label="Document Info &amp; Preflight Help" onclick="if(window.OpenPublisherHelp) window.OpenPublisherHelp.open('document-info')"><i class="fas fa-question"></i></button>
                <button type="button" class="op-sidebar-header-btn op-sidebar-close-btn custom-dialog-close" title="Close" aria-label="Close" onclick="document.getElementById('op-a11y-sidebar').classList.remove('visible')"><i class="fas fa-times"></i></button>
            </div>
        </div>
        <div id="a11y-results-container" class="op-inspector-body"></div>
    `;
    if (workspace) workspace.appendChild(a11yPanel);

    document.getElementById('op-design-checker-sidebar')?.remove();
    const dcPanel = document.createElement('div');
    dcPanel.id = 'op-design-checker-sidebar';
    dcPanel.className = 'sidebar-panel op-sidebar';
    dcPanel.innerHTML = `<div class="op-sidebar-header">
            <span class="op-sidebar-title">Design Checker</span>
            <div class="op-sidebar-top-btns">
                <button type="button" class="op-sidebar-header-btn op-sidebar-help-btn op-modal-help-btn" title="Document Info &amp; Preflight Help" aria-label="Document Info &amp; Preflight Help" onclick="if(window.OpenPublisherHelp) window.OpenPublisherHelp.open('document-info')"><i class="fas fa-question"></i></button>
                <button type="button" class="op-sidebar-header-btn op-sidebar-close-btn custom-dialog-close" title="Close" aria-label="Close" onclick="document.getElementById('op-design-checker-sidebar').classList.remove('visible')"><i class="fas fa-times"></i></button>
            </div>
        </div>
        <div id="design-checker-sidebar-results" class="op-inspector-body"></div>
    `;
    if (workspace) workspace.appendChild(dcPanel);
})();
