// ==========================================
// DASHBOARD (START SCREEN) SYSTEM
// ==========================================

window.DashboardSystem = {
    initialized: false,
    templateData: null,
    
    init: function() {
        if (this.initialized) return;
        this.initialized = true;
        
        // Tab switching logic
        document.querySelectorAll('.dashboard-nav-item[data-tab]').forEach(tab => {
            tab.addEventListener('click', (e) => {
                if (tab.classList.contains('disabled')) return;
                
                // Remove active from all tabs
                document.querySelectorAll('.dashboard-nav-item').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                
                // Hide all panes
                document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
                
                // Show target pane
                const targetId = tab.getAttribute('data-tab');
                document.getElementById(targetId).classList.add('active');
                
                // Handle category specific view if triggered from nav
                if (tab.hasAttribute('data-category')) {
                    this.renderCategoryGrid(tab.getAttribute('data-category'));
                }
            });
        });
        
        // Search Logic
        const searchBox = document.querySelector('.dashboard-search');
        const searchInput = document.getElementById('dashboard-search-input');
        
        if (searchBox && searchInput) {
            searchBox.addEventListener('click', (e) => {
                if (document.activeElement !== searchInput) {
                    searchInput.focus();
                }
            });
            searchBox.addEventListener('mousedown', (e) => {
                // Prevent drag header or grab behavior from stealing focus
                e.stopPropagation();
            });
        }

        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                const query = e.target.value.toLowerCase();
                this.handleSearch(query);
            });
            
            searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    if (searchInput.value) {
                        searchInput.value = '';
                        this.handleSearch('');
                    }
                }
            });
        }

        // Global hotkey support: When dashboard is open, typing printable characters focuses the search bar
        document.addEventListener('keydown', (e) => {
            if (!document.body.classList.contains('dashboard-open')) return;
            const input = document.getElementById('dashboard-search-input');
            if (!input) return;
            
            // If already focused on an input or textarea, let it handle the event
            if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
                return;
            }
            
            // Check if any modal dialog is currently visible
            const dialogBox = document.getElementById('custom-dialog-box');
            if (dialogBox && dialogBox.style.display !== 'none') return;
            
            // Ignore shortcut modifiers
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            
            // Printable single-character keys redirect focus cleanly to the search bar
            if (e.key && e.key.length === 1) {
                input.focus();
            }
        });
        
        // Setup dragging for the dashboard modal
        const dashboardOverlay = document.getElementById('dashboard-overlay');
        const dashboardHeader = dashboardOverlay.querySelector('.dashboard-header');
        
        if (dashboardHeader) {
            let isDraggingDashboard = false;
            let dragStartX, dragStartY, initialLeft, initialTop;
            
            dashboardHeader.style.cursor = 'grab';
            
            dashboardHeader.addEventListener('mousedown', (e) => {
                if (window.innerWidth <= 768) return;
                if (e.target.closest('button, input, .dashboard-search, .custom-dialog-close, .dashboard-skip-btn')) return;
                isDraggingDashboard = true;
                dashboardHeader.style.cursor = 'grabbing';
                dragStartX = e.clientX;
                dragStartY = e.clientY;
                
                const rect = dashboardOverlay.getBoundingClientRect();
                initialLeft = rect.left;
                initialTop = rect.top;
                
                dashboardOverlay.style.transition = 'none';
                dashboardOverlay.style.margin = '0'; // clear potential auto margins
            });

            document.addEventListener('mousemove', (e) => {
                if (!isDraggingDashboard) return;
                e.preventDefault();
                const dx = e.clientX - dragStartX;
                const dy = e.clientY - dragStartY;
                dashboardOverlay.style.left = (initialLeft + dx) + 'px';
                dashboardOverlay.style.top = (initialTop + dy) + 'px';
            });

            document.addEventListener('mouseup', () => {
                if (isDraggingDashboard) {
                    isDraggingDashboard = false;
                    dashboardHeader.style.cursor = 'grab';
                    dashboardOverlay.style.transition = 'opacity 0.3s ease';
                }
            });
        }
        
        this.loadTemplates();
        this.loadRecentFiles();
        
        // Setup initial scroll grids (Blank and Featured)
        document.querySelectorAll('.dashboard-grid-container').forEach(container => {
            this.setupGridScroll(container);
        });
    },
    
    open: function() {
        this.show();
    },
    
    show: function() {
        if (window._documentLoadingActive || window._pendingStartupPublication) {
            return;
        }
        if (this._hideTimer) {
            clearTimeout(this._hideTimer);
            this._hideTimer = null;
        }
        if (this._showTimer) {
            clearTimeout(this._showTimer);
            this._showTimer = null;
        }

        document.body.classList.add('dashboard-open');
        const ft = document.getElementById('float-toolbar');
        if (ft) ft.style.display = 'none';
        const wa = document.getElementById('wa-float-toolbar');
        if (wa) wa.style.display = 'none';

        // Reset any card titles that may have been left in 'Opening...' state
        document.querySelectorAll('.dashboard-template-card').forEach(card => {
            const titleEl = card.querySelector('.dashboard-template-title');
            if (titleEl && card.dataset.templateName) {
                titleEl.textContent = card.dataset.templateName;
            }
        });

        const overlay = document.getElementById('dashboard-overlay');
        if (!overlay) return;
        overlay.style.display = 'flex';
        if (window.innerWidth <= 768) {
            overlay.style.left = '0px';
            overlay.style.top = '0px';
            overlay.style.margin = '0px';
        }
        // Small delay to allow display:flex to apply before setting opacity for transition
        this._showTimer = setTimeout(() => {
            this._showTimer = null;
            if (window._documentLoadingActive || window._pendingStartupPublication || !document.body.classList.contains('dashboard-open')) {
                return;
            }
            overlay.style.opacity = '1';
            const searchInput = document.getElementById('dashboard-search-input');
            if (searchInput && window.innerWidth > 768) {
                searchInput.focus();
            }
        }, 50);
        
        if (!this.initialized) this.init();
    },
    
    hide: function(immediate) {
        if (this._showTimer) {
            clearTimeout(this._showTimer);
            this._showTimer = null;
        }
        if (this._hideTimer) {
            clearTimeout(this._hideTimer);
            this._hideTimer = null;
        }
        document.body.classList.remove('dashboard-open');
        const overlay = document.getElementById('dashboard-overlay');
        if (!overlay) return;
        overlay.style.opacity = '0';
        if (immediate) {
            overlay.style.display = 'none';
        } else {
            this._hideTimer = setTimeout(() => {
                overlay.style.display = 'none';
                this._hideTimer = null;
            }, 300);
        }
    },
    
    close: function(options) {
        const suppressBlank = Boolean(
            (options && options.suppressBlank) ||
            window._documentLoadingActive ||
            window._pendingStartupPublication
        );
        this.hide(suppressBlank);
        if (suppressBlank) {
            return;
        }
        if (typeof state === 'undefined' || !state.pages || state.pages.length === 0) {
            this.startBlank('A4');
        } else {
            if (typeof renderPage === 'function' && state.pages[state.currentPageIndex || 0]) {
                renderPage(state.pages[state.currentPageIndex || 0]);
            }
            if (typeof updateSidebar === 'function') {
                updateSidebar();
            }
            if (typeof updateThumbnails === 'function') {
                updateThumbnails();
            }
        }
    },
    
    startBlank: function(size) {
        this.hide();
        
        // Clear state
        state.pages = [];
        state.hasMasterPage = false;
        state.headersVisible = false;
        state.showHeaderFooterOnFirstPage = true;
        state.pageNumberFormat = 'page-n-of-total';
        state.fontScheme = null;
        if (typeof window.resetDocumentWatermark === 'function') window.resetDocumentWatermark(); else delete state.watermark;
        state.history = [];
        state.historyIndex = -1;
        state.currentPageIndex = 0;
        if (window.MasterHeaderFooterEngine) {
            if (typeof window.MasterHeaderFooterEngine.syncFontSchemeRibbonUI === 'function') window.MasterHeaderFooterEngine.syncFontSchemeRibbonUI();
            if (typeof window.MasterHeaderFooterEngine.syncMasterPageVisualMode === 'function') window.MasterHeaderFooterEngine.syncMasterPageVisualMode(false);
        }
        const titleEl = document.getElementById('doc-title');
        if (titleEl) {
            titleEl.innerText = (window.OPI18n && typeof window.OPI18n.getDefaultDocumentTitle === 'function')
                ? window.OPI18n.getDefaultDocumentTitle(1)
                : 'Publication1';
        }
        if (typeof window.notifyDesktopNewDocument === 'function') {
            window.notifyDesktopNewDocument(true);
        } else {
            window._wrapperBoundTitle = null;
            window._wrapperHasSavedOnDisk = false;
            window._userManuallyRenamedTitle = false;
            if (typeof state !== 'undefined' && state) {
                state._wrapperBoundTitle = null;
                state._wrapperHasSavedOnDisk = false;
            }
        }
        
        if (size === 'Custom') {
            changeSize(); // Native function
        } else {
            setPageSize(size);
            addNewPage();
            if (typeof window.focusPage === 'function') {
                window.focusPage(0);
            }
        }
    },
    
    loadTemplates: function() {
        const url = (typeof window.getTemplateAssetUrl === 'function')
            ? window.getTemplateAssetUrl('elements/templates/template-index.json')
            : (window.location && window.location.protocol === 'file:' ? 'elements/templates/template-index.json' : 'elements/templates/template-index.json?v=5.31.4');
        fetch(url)
            .then(res => res.json())
            .then(data => {
                this.templateData = data;
                this.renderFeatured();
                this.renderMultiPageTemplates();
                this.renderCategoriesRows();
                this.populateCategoriesNav();
            })
            .catch(err => console.error("Dashboard failed to load templates:", err));
    },
    
    lazyObserver: null,
    getLazyObserver: function() {
        if (this.lazyObserver) return this.lazyObserver;
        if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return null;
        this.lazyObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const previewEl = entry.target;
                    observer.unobserve(previewEl);
                    DashboardSystem.loadTemplatePreview(previewEl);
                }
            });
        }, {
            root: null,
            rootMargin: '120px 180px'
        });
        return this.lazyObserver;
    },

    loadTemplatePreview: function(previewContainer) {
        if (!previewContainer || previewContainer.dataset.loaded === 'true') return;
        previewContainer.dataset.loaded = 'true';

        const img = previewContainer.querySelector('img[data-src]');
        const spinner = previewContainer.querySelector('.dashboard-preview-spinner');
        if (!img) return;

        const src = img.dataset.src;
        if (!src) return;

        img.onload = () => {
            if (spinner) spinner.style.display = 'none';
            img.style.opacity = '1';
        };

        img.onerror = () => {
            if (spinner) spinner.style.display = 'none';
            const file = img.dataset.file;
            const w = parseInt(img.dataset.w) || 794;
            const h = parseInt(img.dataset.h) || 1123;
            const sizeLabel = img.dataset.sizeLabel || '';
            const isExpanded = img.dataset.isExpanded === 'true';
            DashboardSystem.renderDynamicFallback(previewContainer, file, w, h, sizeLabel, isExpanded);
        };

        img.src = src;
    },

    createTemplateCard: function(t, isExpanded = false) {
        const div = document.createElement('div');
        div.className = 'dashboard-template-card';
        div.dataset.templateName = t.name;

        const isMobile = window.innerWidth <= 768;
        const baseCardW = isMobile 
            ? (isExpanded ? Math.max(130, Math.floor((Math.min(window.innerWidth, 500) - 36) / 2)) : 155)
            : 200;

        const w = t.width || 794;
        const h = t.height || 1123;
        const scale = baseCardW / w;
        const cardHeight = Math.round(h * scale);

        let sizeLabel = t.format || '';
        if (!sizeLabel) {
            if (typeof window.getPageSizeLabel === 'function') {
                sizeLabel = window.getPageSizeLabel(w, h);
            } else {
                sizeLabel = (w > h) ? 'Landscape' : 'A4';
            }
        }
        if (sizeLabel && /^a\d+$/i.test(sizeLabel)) {
            sizeLabel = sizeLabel.toUpperCase();
        }
        const sizeBadge = `<div class="dashboard-template-badge">${sizeLabel}</div>`;
        const pagesCount = (typeof t.pages === 'number' && t.pages > 1) ? t.pages : 1;
        const pagesBadge = pagesCount > 1 ? `<div class="dashboard-template-pages-badge">${pagesCount} Pages</div>` : '';

        // Check if pre-rendered WebP thumbnail is available
        const thumbFile = t.thumbnail || t.file.replace(/\.opub$/, '.webp');
        const thumbUrl = (typeof window.getTemplateAssetUrl === 'function')
            ? window.getTemplateAssetUrl(`elements/templates/thumbnails/${thumbFile}`)
            : (window.location && window.location.protocol === 'file:' 
                ? `elements/templates/thumbnails/${thumbFile}` 
                : `elements/templates/thumbnails/${thumbFile}?v=5.31.4`);

        div.innerHTML = `
            <div class="dashboard-template-preview" style="height:${cardHeight}px; background:var(--ruler-bg, #f4f4f4); position:relative; overflow:hidden; display:flex; align-items:center; justify-content:center;">
                <div class="dashboard-preview-spinner"><i class="fas fa-circle-notch fa-spin"></i></div>
                <img data-src="${thumbUrl}" data-file="${t.file}" data-w="${w}" data-h="${h}" data-size-label="${sizeLabel}" data-pages="${pagesCount}" data-is-expanded="${isExpanded}" alt="${t.name}" style="width:100%; height:100%; object-fit:contain; display:block; opacity:0; transition:opacity 0.25s ease;">
                <button type="button" class="dashboard-template-link-btn" title="Copy static link" aria-label="Copy static link to ${t.name}"><i class="fas fa-link"></i></button>
                ${pagesBadge}
                ${sizeBadge}
            </div>
            <div class="dashboard-template-title">${t.name}</div>
        `;

        const linkBtn = div.querySelector('.dashboard-template-link-btn');
        if (linkBtn) {
            linkBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof window.copyTemplateStaticLink === 'function') {
                    window.copyTemplateStaticLink(t, null, linkBtn);
                }
            };
        }

        const previewEl = div.querySelector('.dashboard-template-preview');
        const observer = this.getLazyObserver();
        if (observer && previewEl) {
            observer.observe(previewEl);
        } else if (previewEl) {
            this.loadTemplatePreview(previewEl);
        }

        // Load project on-demand ONLY when the user clicks!
        div.onclick = () => {
            const fileUrl = (typeof window.getTemplateAssetUrl === 'function')
                ? window.getTemplateAssetUrl(`elements/templates/files/${t.file}`)
                : (window.location && window.location.protocol === 'file:' ? `elements/templates/files/${t.file}` : `elements/templates/files/${t.file}?v=5.31.4`);
            
            const titleEl = div.querySelector('.dashboard-template-title');
            const origTitle = t.name;
            if (titleEl) titleEl.textContent = 'Opening...';

            fetch(fileUrl)
                .then(res => res.json())
                .then(opubData => {
                    this.hide();
                    if (typeof window.handlePublisherFileLoad === 'function') {
                        window.handlePublisherFileLoad(opubData);
                    } else if (typeof loadTemplate === 'function') {
                        loadTemplate(opubData);
                    }
                })
                .catch(err => {
                    console.error("Failed to load template project:", err);
                    if (titleEl) titleEl.textContent = origTitle;
                })
                .finally(() => {
                    // Reset card title after overlay transition completes
                    setTimeout(() => {
                        if (titleEl) titleEl.textContent = origTitle;
                    }, 350);
                });
        };
        
        return div;
    },

    renderDynamicFallback: function(previewContainer, fileName, defaultW, defaultH, sizeLabel, isExpanded) {
        if (!previewContainer) return;
        const fileUrl = (typeof window.getTemplateAssetUrl === 'function')
            ? window.getTemplateAssetUrl(`elements/templates/files/${fileName}`)
            : (window.location && window.location.protocol === 'file:' ? `elements/templates/files/${fileName}` : `elements/templates/files/${fileName}?v=5.31.4`);

        fetch(fileUrl)
            .then(res => res.json())
            .then(opubData => {
                const page = (window.OpenPublisherMultiPageTemplates && typeof window.OpenPublisherMultiPageTemplates.getPreviewPage === 'function')
                    ? window.OpenPublisherMultiPageTemplates.getPreviewPage(opubData)
                    : ((opubData.hasMasterPage && Array.isArray(opubData.pages) && opubData.pages.length > 1) ? opubData.pages[1] : opubData.pages[0]);
                const docPageCount = (window.OpenPublisherMultiPageTemplates && typeof window.OpenPublisherMultiPageTemplates.getDocumentPageCount === 'function')
                    ? window.OpenPublisherMultiPageTemplates.getDocumentPageCount(opubData)
                    : (Array.isArray(opubData.pages) ? Math.max(1, opubData.pages.length - (opubData.hasMasterPage ? 1 : 0)) : 1);
                let previewHTML = '';
                if (page && Array.isArray(page.elements)) {
                    page.elements.forEach(el => {
                        const inner = el.innerHTML || (el.imgSrc ? `<img src="${el.imgSrc}" style="width:100%;height:100%;object-fit:${(el.imgStyle && el.imgStyle.objectFit) || el.objectFit || 'contain'};display:block;">` : '');
                        previewHTML += `<div style="position:absolute; top:${el.top}; left:${el.left}; width:${el.width}; height:${el.height}; z-index:${el.zIndex}; transform:${el.transform || 'none'};">${inner}</div>`;
                    });
                }

                const w = parseInt(page.width) || defaultW || 794;
                const h = parseInt(page.height) || defaultH || 1123;
                const isMobile = window.innerWidth <= 768;
                const baseCardW = isMobile 
                    ? (isExpanded ? Math.max(130, Math.floor((Math.min(window.innerWidth, 500) - 36) / 2)) : 155)
                    : 200;
                const scale = baseCardW / w;
                const cardHeight = Math.round(h * scale);

                let badge = sizeLabel;
                if (!badge) {
                    if (typeof window.getPageSizeLabel === 'function') {
                        badge = window.getPageSizeLabel(w, h);
                    } else {
                        badge = `${w}x${h}`;
                    }
                }
                if (badge && /^a\d+$/i.test(badge)) {
                    badge = badge.toUpperCase();
                }

                const pagesBadge = docPageCount > 1 ? `<div class="dashboard-template-pages-badge">${docPageCount} Pages</div>` : '';
                const existingLinkBtn = previewContainer.querySelector('.dashboard-template-link-btn');
                previewContainer.style.height = `${cardHeight}px`;
                previewContainer.innerHTML = `
                    <div style="
                        width: ${page.width}; 
                        height: ${page.height}; 
                        background: ${page.background}; 
                        transform: scale(${scale}); 
                        transform-origin: 0 0; 
                        overflow: hidden; 
                        position: absolute; 
                        top: 0; left: 0;
                        pointer-events: none;
                    ">
                        ${previewHTML}
                    </div>
                    ${pagesBadge}
                    <div class="dashboard-template-badge">${badge}</div>
                `;
                if (existingLinkBtn) {
                    previewContainer.appendChild(existingLinkBtn);
                }
            })
            .catch(err => {
                previewContainer.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;color:#999;font-size:0.75rem;height:100%;">Preview Unavailable</div>`;
            });
    },

    setupGridScroll: function(gridWrapper) {
        if (gridWrapper.dataset.scrollSetup) return;
        gridWrapper.dataset.scrollSetup = "true";
        
        const grid = gridWrapper.querySelector('.dashboard-template-grid, .dashboard-blank-grid');
        const leftBtn = gridWrapper.querySelector('.dashboard-scroll-left');
        const rightBtn = gridWrapper.querySelector('.dashboard-scroll-right');
        if (!grid || !leftBtn || !rightBtn) return;
        
        const updateButtons = () => {
            if (grid.scrollLeft > 0) {
                leftBtn.classList.add('visible');
            } else {
                leftBtn.classList.remove('visible');
            }
            if (grid.scrollLeft + grid.clientWidth < grid.scrollWidth - 1) {
                rightBtn.classList.add('visible');
            } else {
                rightBtn.classList.remove('visible');
            }
        };
        
        grid.addEventListener('scroll', updateButtons);
        // Timeout to allow layout to settle before checking scrollWidth
        setTimeout(updateButtons, 100);
        window.addEventListener('resize', updateButtons);
        
        leftBtn.addEventListener('click', () => {
            grid.scrollBy({ left: -300, behavior: 'smooth' });
        });
        rightBtn.addEventListener('click', () => {
            grid.scrollBy({ left: 300, behavior: 'smooth' });
        });
        
        // Touch / Drag to scroll
        let isDown = false;
        let startX;
        let scrollLeft;
        
        grid.addEventListener('mousedown', (e) => {
            // Prevent drag if clicking on a card or button that should handle its own event
            isDown = true;
            grid.style.cursor = 'grabbing';
            startX = e.pageX - grid.offsetLeft;
            scrollLeft = grid.scrollLeft;
        });
        grid.addEventListener('mouseleave', () => {
            isDown = false;
            grid.style.cursor = 'default';
        });
        grid.addEventListener('mouseup', () => {
            isDown = false;
            grid.style.cursor = 'default';
        });
        grid.addEventListener('mousemove', (e) => {
            if (!isDown) return;
            e.preventDefault();
            const x = e.pageX - grid.offsetLeft;
            const walk = (x - startX) * 2; // Scroll fast multiplier
            grid.scrollLeft = scrollLeft - walk;
        });
    },
    
    sortPortraitBeforeLandscape: function(templates) {
        if (!Array.isArray(templates)) return [];
        const portraitOrSquare = [];
        const landscape = [];
        templates.forEach(t => {
            if (!t) return;
            const w = Number(t.width) || 794;
            const h = Number(t.height) || 1123;
            if (w > h) {
                landscape.push(t);
            } else {
                portraitOrSquare.push(t);
            }
        });
        return portraitOrSquare.concat(landscape);
    },

    renderFeatured: function() {
        const featuredContainer = document.getElementById('dashboard-featured-grid');
        if (!featuredContainer || !this.templateData) return;
        featuredContainer.innerHTML = '';

        // Curated hand-picked featured templates: the best of the premium collection
        const featured = [
            { name: 'Winter Wonderland Workshop',             file: 'flyers_winter_wonderland_workshop.opub', category: 'Flyers' },
            { name: 'Back To School',                         file: 'posters_back_to_school.opub',            category: 'Posters' },
            { name: 'Dear Santa Letter',                      file: 'letterheads_dear_santa.opub',             category: 'Letterheads' },
            { name: 'Your Elf is Back Letter',                file: 'letterheads_your_elf_is_back.opub',       category: 'Letterheads' },
            { name: 'Gardening Club Event Flyer',             file: 'flyers_gardening_club.opub',              category: 'Flyers' },
            { name: 'After School Art Club Flyer',            file: 'flyers_after_school_art_club.opub',       category: 'Flyers' },
            { name: 'After School IT Club Flyer',             file: 'flyers_it_club.opub',                     category: 'Flyers' },
            { name: 'Electrician Services Flyer',             file: 'flyers_electrician.opub',                 category: 'Flyers' },
            { name: 'Auto Repair & Service Flyer',            file: 'flyers_auto_repair.opub',                 category: 'Flyers' },
            { name: 'Music Lessons Academy Flyer',            file: 'flyers_music_lessons.opub',               category: 'Flyers' },
            { name: 'Dog Groomer Flyer',                      file: 'flyers_dog_groomer.opub',                 category: 'Flyers' },
            { name: 'Exploring Abstract Concepts Flyer',      file: 'flyers_exploring_abstract_concepts.opub', category: 'Flyers' },
            { name: 'Executive Summary',                      file: 'reports_executive_summary.opub',         category: 'Reports' },
            { name: 'Black Tie Gala',                         file: 'invitations_black_tie_gala.opub',         category: 'Invitations' },
            { name: 'Nightclub Event',                        file: 'flyers_nightclub_event.opub',             category: 'Flyers' },
            { name: 'Creative Director',                      file: 'resumes_creative_director.opub',          category: 'Resumes' },
            { name: 'Gaming Magazine',                        file: 'magazines_gaming_cover.opub',             category: 'Magazines' },
            { name: 'Yacht Charter',                          file: 'brochures_yacht_charter.opub',            category: 'Brochures' },
            { name: "Santa's Official Nice List Certificate", file: 'certificates_santa_nice_list.opub',       category: 'Certificates' },
            { name: 'Gold Excellence Award',                  file: 'certificates_excellence_gold.opub',       category: 'Certificates' },
        ];

        const resolved = featured.map(item => {
            const catTemplates = this.templateData[item.category];
            const template = catTemplates
                ? catTemplates.find(t => t.file === item.file)
                : null;
            return template || { name: item.name, file: item.file };
        });

        this.sortPortraitBeforeLandscape(resolved).forEach(t => {
            featuredContainer.appendChild(this.createTemplateCard(t));
        });
    },

    renderMultiPageTemplates: function() {
        const section = document.getElementById('dashboard-multipage-section');
        const grid = document.getElementById('dashboard-multipage-grid');
        if (!section || !grid || !this.templateData) return;

        grid.innerHTML = '';
        const seenFiles = new Set();
        const multiPageTemplates = [];

        Object.keys(this.templateData).forEach(cat => {
            const list = this.templateData[cat];
            if (!Array.isArray(list)) return;
            list.forEach(t => {
                if (t && typeof t.pages === 'number' && t.pages > 1 && t.file && !seenFiles.has(t.file)) {
                    seenFiles.add(t.file);
                    multiPageTemplates.push(t);
                }
            });
        });

        if (multiPageTemplates.length === 0) {
            section.style.display = 'none';
            return;
        }

        section.style.display = '';
        this.sortPortraitBeforeLandscape(multiPageTemplates).forEach(t => {
            grid.appendChild(this.createTemplateCard(t));
        });

        const gridContainer = grid.closest('.dashboard-grid-container');
        if (gridContainer) {
            this.setupGridScroll(gridContainer);
        }
        setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
    },

    
    renderCategoriesRows: function() {
        const container = document.getElementById('dashboard-categories-container');
        if (!container || !this.templateData) return;
        container.innerHTML = '';
        
        const cats = Object.keys(this.templateData);
        cats.forEach(cat => {
            const templates = this.templateData[cat];
            if (!templates || templates.length === 0) return;
            
            const section = document.createElement('div');
            section.className = 'dashboard-section';
            
            const header = document.createElement('div');
            header.className = 'dashboard-section-title';
            header.innerHTML = `<span>${cat}</span> <a onclick="DashboardSystem.openCategory('${cat}')">See all &rarr;</a>`;
            
            const gridContainer = document.createElement('div');
            gridContainer.className = 'dashboard-grid-container';
            
            const leftBtn = document.createElement('div');
            leftBtn.className = 'dashboard-scroll-btn dashboard-scroll-left';
            leftBtn.innerHTML = '<i class="fas fa-chevron-left"></i>';
            
            const rightBtn = document.createElement('div');
            rightBtn.className = 'dashboard-scroll-btn dashboard-scroll-right';
            rightBtn.innerHTML = '<i class="fas fa-chevron-right"></i>';
            
            const grid = document.createElement('div');
            grid.className = 'dashboard-template-grid';
            
            // Show up to 10 in the row for better scrolling demo, with landscape cards grouped at far right
            const max = Math.min(templates.length, 10);
            const orderedTemplates = this.sortPortraitBeforeLandscape(templates.slice(0, max));
            orderedTemplates.forEach(t => {
                grid.appendChild(this.createTemplateCard(t));
            });
            
            gridContainer.appendChild(leftBtn);
            gridContainer.appendChild(grid);
            gridContainer.appendChild(rightBtn);
            
            section.appendChild(header);
            section.appendChild(gridContainer);
            container.appendChild(section);
            
            // Setup scrolling functionality
            DashboardSystem.setupGridScroll(gridContainer);
        });
    },
    
    populateCategoriesNav: function() {
        const navContainer = document.getElementById('dashboard-nav-categories');
        if (!navContainer || !this.templateData) return;
        navContainer.innerHTML = '';
        
        const cats = Object.keys(this.templateData);
        cats.forEach(cat => {
            const item = document.createElement('div');
            item.className = 'dashboard-nav-item';
            item.setAttribute('data-tab', 'dashboard-tab-category');
            item.setAttribute('data-category', cat);
            // We use standard icon for all, but could map if needed
            item.innerHTML = `<i class="far fa-file-alt"></i> ${cat}`;
            
            item.addEventListener('click', (e) => {
                document.querySelectorAll('.dashboard-nav-item').forEach(t => t.classList.remove('active'));
                item.classList.add('active');
                
                document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
                document.getElementById('dashboard-tab-category').classList.add('active');
                
                this.renderCategoryGrid(cat);
            });
            
            navContainer.appendChild(item);
        });
    },
    
    openCategory: function(catName) {
        // Find the nav item and click it
        const navItem = document.querySelector(`.dashboard-nav-item[data-category="${catName}"]`);
        if (navItem) {
            navItem.click();
        } else {
            // Fallback
            document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
            document.getElementById('dashboard-tab-category').classList.add('active');
            this.renderCategoryGrid(catName);
        }
    },
    
    renderCategoryGrid: function(catName) {
        const titleEl = document.getElementById('dashboard-category-title');
        const gridEl = document.getElementById('dashboard-category-grid');
        
        if (!titleEl || !gridEl || !this.templateData) return;
        
        titleEl.textContent = catName;
        gridEl.innerHTML = '';
        
        const templates = this.templateData[catName] || [];
        templates.forEach(t => {
            gridEl.appendChild(this.createTemplateCard(t, true));
        });
    },
    
    handleSearch: function(query) {
        // If query is empty, go back to New tab without losing search input focus
        if (!query.trim()) {
            const wasFocused = (document.activeElement === document.getElementById('dashboard-search-input'));
            document.querySelectorAll('.dashboard-nav-item').forEach(t => t.classList.remove('active'));
            const newTab = document.getElementById('nav-tab-new');
            if (newTab) newTab.classList.add('active');
            document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
            const newPane = document.getElementById('dashboard-tab-new');
            if (newPane) newPane.classList.add('active');
            if (wasFocused) {
                const input = document.getElementById('dashboard-search-input');
                if (input && document.activeElement !== input) input.focus();
            }
            return;
        }
        
        if (!this.templateData) return;
        
        // Deselect all tabs
        document.querySelectorAll('.dashboard-nav-item').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
        
        // Show Search pane
        const searchPane = document.getElementById('dashboard-tab-search');
        searchPane.classList.add('active');
        
        const titleEl = document.getElementById('dashboard-search-title');
        const gridEl = document.getElementById('dashboard-search-grid');
        
        titleEl.textContent = `Search Results for "${query}"`;
        gridEl.innerHTML = '';
        
        let found = 0;
        Object.keys(this.templateData).forEach(cat => {
            this.templateData[cat].forEach(t => {
                if (t.name.toLowerCase().includes(query) || cat.toLowerCase().includes(query)) {
                    gridEl.appendChild(this.createTemplateCard(t, true));
                    found++;
                }
            });
        });
        
        if (found === 0) {
            gridEl.innerHTML = `<div style="grid-column: 1/-1; padding: 40px; text-align: center; color: var(--ui-text-muted);">No templates found matching "${query}"</div>`;
        }
    },
    
    loadRecentFiles: function() {
        const recentContainer = document.getElementById('dashboard-recent-grid');
        if (!recentContainer) return;
        
        let recentFiles = [];
        try {
            const stored = localStorage.getItem('op_recent_files');
            if (stored) recentFiles = JSON.parse(stored);
        } catch (e) {
            console.warn("Failed to load recent files", e);
        }
        
        if (recentFiles.length === 0) {
            recentContainer.innerHTML = `
                <div class="dashboard-recent-empty" style="grid-column: 1/-1;">
                    <i class="far fa-folder-open"></i>
                    <div>No recent files yet.</div>
                    <div style="font-size: 0.9rem; margin-top: 5px;">Create a new document or open an existing one to see it here.</div>
                </div>
            `;
            return;
        }
        
        recentContainer.innerHTML = '';
        
        recentFiles.forEach(file => {
            const date = new Date(file.lastModified);
            const dateStr = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
            
            const card = document.createElement('div');
            card.className = 'dashboard-template-card';
            
            const badge = file.pageSize ? `<div class="dashboard-template-badge">${file.pageSize}</div>` : '';
            const thumbSrc = file.thumbnail || 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAlIiBoZWlnaHQ9IjEwMCUiPjxyZWN0IHdpZHRoPSIxMDAlIiBoZWlnaHQ9IjEwMCUiIGZpbGw9IiNlZWVlZWUiLz48L3N2Zz4='; // Fallback grey rect
            
            card.innerHTML = `
                <div class="dashboard-template-preview" style="background-image: url('${thumbSrc}'); background-size: cover;">
                    ${badge}
                </div>
                <div class="dashboard-template-title">${file.name}</div>
                <div style="font-size: 0.75rem; color: var(--ui-text-muted); margin-top: 2px;">${dateStr}</div>
            `;
            
            card.onclick = () => {
                this.hide();
                if (file.data && typeof window.handlePublisherFileLoad === 'function') {
                    window.handlePublisherFileLoad(file.data);
                } else if (file.data) {
                    // Fallback direct load
                    state.pages = [];
                    state.history = [];
                    state.historyIndex = -1;
                    
                    const fileData = file.data || {};
                    state.dpi = fileData.dpi || (fileData.pages && fileData.pages[0] && fileData.pages[0].dpi) || 96;
                    const savedGlobalUnit = (window.UnitConversionService && typeof window.UnitConversionService.getSavedUnit === 'function')
                        ? window.UnitConversionService.getSavedUnit()
                        : null;
                    const resolvedUnit = savedGlobalUnit || ((fileData.rulerUnit && fileData.rulerUnitExplicit) ? fileData.rulerUnit : (fileData.unit || 'cm'));
                    state.unit = resolvedUnit;
                    state.format = fileData.format || (fileData.pages && fileData.pages[0] && fileData.pages[0].format) || (file.pageSize !== 'Custom' ? file.pageSize : null) || null;
                    state.margins = fileData.margins;
                    state.marginsDpi = fileData.marginsDpi || state.dpi;
                    state.hasMasterPage = fileData.hasMasterPage || false;
                    state.headersVisible = typeof fileData.headersVisible === 'boolean' ? fileData.headersVisible : (state.hasMasterPage || false);
                    state.isSpreadMode = !!fileData.isSpreadMode;
                    state.coverPageAlone = (typeof fileData.coverPageAlone === 'boolean') ? fileData.coverPageAlone : true;
                    state.rulerOriginX = fileData.rulerOriginX || 0;
                    state.rulerOriginY = fileData.rulerOriginY || 0;
                    state.rulerUnit = resolvedUnit;
                    state._userExplicitRulerUnit = !!(savedGlobalUnit || fileData.rulerUnitExplicit);
                    if (window.DimensionControlService && typeof window.DimensionControlService.sync === 'function') {
                        window.DimensionControlService.sync(null, true);
                    }
                    state.documentProperties = fileData.documentProperties || { author: '', company: '', subject: '', keywords: '' };

                    state.pages = JSON.parse(JSON.stringify(fileData.pages || []));
                    if (typeof window.normalizeLegacySpreadPagesOnLoad === 'function') {
                        state.pages = window.normalizeLegacySpreadPagesOnLoad(state.pages, state.isSpreadMode, !!state.hasMasterPage, fileData.spreadModelVersion);
                    }
                    if (typeof window.syncSpreadRibbonUI === 'function') window.syncSpreadRibbonUI();
                    if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.migrateLoadedDocument === 'function') {
                        window.MasterHeaderFooterEngine.migrateLoadedDocument(fileData);
                    }
                    const initialIdx = (state.hasMasterPage && state.pages.length > 1) ? 1 : 0;
                    state.currentPageIndex = initialIdx;
                    if (window.VariableFontsEngine && typeof window.VariableFontsEngine.restoreFromOpub === 'function') {
                        Promise.resolve(window.VariableFontsEngine.restoreFromOpub(fileData.variableFonts || null, fileData)).catch(() => false);
                    }
                    renderPage(state.pages[initialIdx]);
                    updateSidebar();
                }
            };
            
            recentContainer.appendChild(card);
        });
    },
    
    // Call this whenever a file is saved or opened to update the recent list
    addToRecent: function(name, opubData, thumbDataUrl, pageSizeLabel) {
        if (typeof name === 'object' && name !== null && !opubData) {
            opubData = name;
            name = opubData.title || 'Untitled';
        }
        try {
            let recentFiles = [];
            const stored = localStorage.getItem('op_recent_files');
            if (stored) recentFiles = JSON.parse(stored);
            
            // Remove if already exists (to bump to top)
            recentFiles = recentFiles.filter(f => f.name !== name);
            
            const explicitSizeLabel = (pageSizeLabel && pageSizeLabel !== 'Custom')
                ? pageSizeLabel
                : ((opubData && opubData.format) || (typeof state !== 'undefined' && state.format) || pageSizeLabel || 'Custom');

            recentFiles.unshift({
                name: name,
                thumbnail: thumbDataUrl,
                lastModified: new Date().toISOString(),
                pageSize: explicitSizeLabel,
                data: opubData
            });
            
            // Keep only last 12
            if (recentFiles.length > 12) recentFiles = recentFiles.slice(0, 12);
            
            localStorage.setItem('op_recent_files', JSON.stringify(recentFiles));
            this.loadRecentFiles(); // Refresh UI
        } catch (e) {
            console.warn("Failed to save to recent files (possibly too large for localStorage)", e);
        }
    }
};
