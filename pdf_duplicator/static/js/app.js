// Apple HIG PDF Duplicator & Sign Studio - Multi-Signature Application Logic

document.addEventListener("DOMContentLoaded", () => {
    const store = window.appStore;

    // Formats the server can open (it converts non-PDFs to PDF on upload)
    const DOCUMENT_EXTENSIONS = new Set(window.DOCUMENT_EXTENSIONS || [".pdf"]);
    const fileExtension = (name) => { const m = /\.[^./\\]+$/.exec(name || ""); return m ? m[0].toLowerCase() : ""; };
    const isOpenableDocument = (file) => file.type === "application/pdf" || DOCUMENT_EXTENSIONS.has(fileExtension(file.name));
    // "contract.docx" -> "contract.pdf": every save is a PDF, whatever was opened
    const asPdfName = (name) => (name || "document").replace(/\.[^./\\]+$/, "") + ".pdf";

    // --- DOM Elements ---
    const themeToggleBtn = document.getElementById("themeToggleBtn");
    const pwaInstallBtn = document.getElementById("pwaInstallBtn");
    const segmentedButtons = document.querySelectorAll(".segmented-item");
    
    // Cards
    const documentUploadCard = document.getElementById("documentUploadCard");
    const signControlsCard = document.getElementById("signControlsCard");
    const textControlsCard = document.getElementById("textControlsCard");
    const mergeControlsCard = document.getElementById("mergeControlsCard");
    const duplicateControlsCard = document.getElementById("duplicateControlsCard");
    const cloneControlsCard = document.getElementById("cloneControlsCard");
    const removeControlsCard = document.getElementById("removeControlsCard");
    
    // Merge Controls
    const mergeDropzone = document.getElementById("mergeDropzone");
    const mergeFileInput = document.getElementById("mergeFileInput");
    const mergeFileList = document.getElementById("mergeFileList");
    const customOutputFilenameInput = document.getElementById("customOutputFilenameInput");
    
    // Upload & Doc
    const dropzone = document.getElementById("dropzone");
    const pdfFileInput = document.getElementById("pdfFileInput");
    const docInfoCard = document.getElementById("docInfoCard");
    const docName = document.getElementById("docName");
    const docMeta = document.getElementById("docMeta");
    const removeDocBtn = document.getElementById("removeDocBtn");
    const passwordSection = document.getElementById("passwordSection");
    const pdfPasswordInput = document.getElementById("pdfPasswordInput");

    // Action Button
    const processActionBtn = document.getElementById("processActionBtn");
    const actionBtnText = document.getElementById("actionBtnText");
    const actionSpinner = document.getElementById("actionSpinner");
    const statusAlert = document.getElementById("statusAlert");

    // --- Sidebar Resize Handle ---
    (function initSidebarResize() {
        const handle = document.getElementById("sidebarResizeHandle");
        const sidebar = document.getElementById("sidebarPanel");
        if (!handle || !sidebar) return;

        let isResizing = false;
        let startX = 0;
        let startWidth = 0;
        const MIN_WIDTH = 160;
        const MAX_WIDTH = 480;

        handle.addEventListener("mousedown", (e) => {
            isResizing = true;
            startX = e.clientX;
            startWidth = sidebar.offsetWidth;
            handle.classList.add("dragging");
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
            e.preventDefault();
        });

        document.addEventListener("mousemove", (e) => {
            if (!isResizing) return;
            const dx = e.clientX - startX;
            const newWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + dx));
            sidebar.style.width = newWidth + "px";
        });

        document.addEventListener("mouseup", () => {
            if (!isResizing) return;
            isResizing = false;
            handle.classList.remove("dragging");
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
        });
    })();

    // Stage
    const stageViewport = document.getElementById("stageViewport") || document.querySelector(".stage-viewport");
    const emptyStageNotice = document.getElementById("emptyStageNotice");
    const pdfCanvasContainer = document.getElementById("pdfCanvasContainer");
    const pdfPageImg = document.getElementById("pdfPageImg");
    const prevPageBtn = document.getElementById("prevPageBtn");
    const nextPageBtn = document.getElementById("nextPageBtn");
    const currentPageNumEl = document.getElementById("currentPageNum");
    const totalPagesNumEl = document.getElementById("totalPagesNum");
    const thumbnailRibbon = document.getElementById("thumbnailRibbon");

    // Multi-Signature Controls
    const openSigStudioBtn = document.getElementById("openSigStudioBtn");
    
    const signPagesMode = document.getElementById("signPagesMode");
    const customPageRangeGroup = document.getElementById("customPageRangeGroup");
    const signPageSpecInput = document.getElementById("signPageSpecInput");
    
    const sigXInput = document.getElementById("sigXInput");
    const sigYInput = document.getElementById("sigYInput");
    const sigWInput = document.getElementById("sigWInput");
    const sigHInput = document.getElementById("sigHInput");

    const sigRotSlider = document.getElementById("sigRotSlider");
    const sigRotValue = document.getElementById("sigRotValue");
    const sigRotResetBtn = document.getElementById("sigRotResetBtn");
    const sigRot90Btn = document.getElementById("sigRot90Btn");

    const undoBtn = document.getElementById("undoBtn");
    const redoBtn = document.getElementById("redoBtn");

    // Duplication Inputs
    const dupPagesInput = document.getElementById("dupPagesInput");
    const dupCountInput = document.getElementById("dupCountInput");
    const stepperMinusBtn = document.getElementById("stepperMinusBtn");
    const stepperPlusBtn = document.getElementById("stepperPlusBtn");

    // Remove Pages Inputs. pagesToRemove holds 1-based page numbers; the text field and the
    // thumbnail toggles both edit it, and each redraws from it.
    const removePagesInput = document.getElementById("removePagesInput");
    const removeCurrentPageBtn = document.getElementById("removeCurrentPageBtn");
    const removeClearBtn = document.getElementById("removeClearBtn");
    const removeSummary = document.getElementById("removeSummary");
    let pagesToRemove = new Set();
    let removeSpecError = "";

    // Signature Studio Modal
    const sigStudioModal = document.getElementById("sigStudioModal");
    const closeSigStudioBtn = document.getElementById("closeSigStudioBtn");
    const cancelSigModalBtn = document.getElementById("cancelSigModalBtn");
    const saveSigModalBtn = document.getElementById("saveSigModalBtn");
    const modalTabs = document.querySelectorAll(".modal-tab");
    const tabDraw = document.getElementById("tabDraw");
    const tabUpload = document.getElementById("tabUpload");
    const tabLibrary = document.getElementById("tabLibrary");
    const sigLibraryGrid = document.getElementById("sigLibraryGrid");
    
    const sigCanvas = document.getElementById("sigCanvas");
    const canvasCtx = sigCanvas ? sigCanvas.getContext("2d") : null;
    const clearCanvasBtn = document.getElementById("clearCanvasBtn");
    const colorBtns = document.querySelectorAll(".color-btn");
    const strokeWidthInput = document.getElementById("strokeWidthInput");
    const sigImageFileInput = document.getElementById("sigImageFileInput");
    const sigUploadDropzone = document.querySelector(".sig-upload-dropzone");
    const uploadedSigPreview = document.getElementById("uploadedSigPreview");
    const uploadedSigImg = document.getElementById("uploadedSigImg");

    // Active Selection State
    let selectedSigId = null;
    let isDrawing = false;
    let activeColor = "#000000";
    let strokeWidth = 3;
    let canvasScale = 1; // backing-buffer px per CSS px for sigCanvas; keeps drawn strokes sharp on HiDPI screens

    // Pen & check mark tools (see "Pen & Marks" below). Declared up here because the toolbar and
    // overlay renderers that read them are defined earlier in this file than the tools themselves.
    const toolPenBtn = document.getElementById("toolPenBtn");
    const toolMarkBtn = document.getElementById("toolMarkBtn");
    const inkBanner = document.getElementById("inkBanner");
    const inkBannerText = document.getElementById("inkBannerText");
    const stopInkBtn = document.getElementById("stopInkBtn");
    const inkEditor = document.getElementById("inkEditor");
    const inkEditorHint = document.getElementById("inkEditorHint");
    const markShapeRow = document.getElementById("markShapeRow");
    const markShapeBtns = document.querySelectorAll(".mark-shape-btn");
    const inkColorBtns = document.querySelectorAll(".ink-color-btn");
    const inkWidthSlider = document.getElementById("inkWidthSlider");
    const inkWidthValue = document.getElementById("inkWidthValue");
    let activeInkTool = null; // null | "pen" | "mark" | "eraser"
    let lastInkId = null;     // pen item the next nearby stroke prefers to join (one handwritten word/line = one item)
    const penSessionIds = new Set(); // pen items drawn since the tool was picked; only these get joined
    const penSettings = { color: "#000000", width: 1.5 };
    // A new mark copies the size/weight of the last one placed or adjusted, so a form's boxes match.
    const markSettings = { shape: "check", size: 12, lineRatio: 0.13 };

    // Eraser (see "Eraser" below): wide ink strokes in a color picked from the page, so they paint
    // over whatever is there. auto = each stroke takes the page color where it starts.
    const toolEraserBtn = document.getElementById("toolEraserBtn");
    const inkBannerSwatch = document.getElementById("inkBannerSwatch");
    const inkBannerPickBtn = document.getElementById("inkBannerPickBtn");
    const colorLoupe = document.getElementById("colorPickLoupe");
    const eraserSettings = { color: "#ffffff", width: 12, auto: false };
    let colorPicking = false; // the next press on the page picks the eraser / redaction fill color

    // Redaction (see "Redact" below): boxes whose content is permanently removed on save.
    const toolRedactBtn = document.getElementById("toolRedactBtn");
    const redactSettings = { color: "#000000" };
    const redactControls = {
        hint: document.getElementById("redactHint"),
        editor: document.getElementById("redactEditor"),
        swatch: document.getElementById("redactColorSwatch"),
        hex: document.getElementById("redactColorHex"),
        pickBtn: document.getElementById("redactPickBtn"),
        presets: document.querySelector(".redact-presets"),
        count: document.getElementById("redactCount")
    };
    const eraserControls = {
        hint: document.getElementById("eraserHint"),
        editor: document.getElementById("eraserEditor"),
        swatch: document.getElementById("eraserColorSwatch"),
        hex: document.getElementById("eraserColorHex"),
        pickBtn: document.getElementById("eraserPickBtn"),
        presets: document.querySelector(".eraser-presets"),
        auto: document.getElementById("eraserAutoToggle"),
        width: document.getElementById("eraserWidthSlider"),
        widthValue: document.getElementById("eraserWidthValue")
    };
    const ERASER_RECENTS_KEY = "pdf_studio_eraser_colors";
    let eraserRecents = [];
    try { eraserRecents = JSON.parse(localStorage.getItem(ERASER_RECENTS_KEY) || "[]").filter(c => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 5); }
    catch (e) { eraserRecents = []; }


    // --- PWA Installation Event Listener ---
    let deferredInstallPrompt = null;
    window.addEventListener("beforeinstallprompt", (e) => {
        e.preventDefault();
        deferredInstallPrompt = e;
        if (pwaInstallBtn) pwaInstallBtn.classList.remove("hidden");
    });

    if (pwaInstallBtn) {
        pwaInstallBtn.addEventListener("click", () => {
            if (deferredInstallPrompt) {
                deferredInstallPrompt.prompt();
                deferredInstallPrompt.userChoice.then((choiceResult) => {
                    if (choiceResult.outcome === "accepted") {
                        console.log("[PWA] User accepted install prompt");
                    }
                    deferredInstallPrompt = null;
                    pwaInstallBtn.classList.add("hidden");
                });
            }
        });
    }

    // --- Theme Subscriptions ---
    if (store.state.theme === "light-mode") {
        document.body.classList.remove("dark-mode");
        document.body.classList.add("light-mode");
    }

    themeToggleBtn.addEventListener("click", () => {
        const nextTheme = document.body.classList.contains("dark-mode") ? "light-mode" : "dark-mode";
        store.setTheme(nextTheme);
    });

    store.subscribe("theme:changed", (theme) => {
        document.body.className = theme;
    });

    // --- Mode Switcher Subscriptions ---
    segmentedButtons.forEach(btn => {
        btn.addEventListener("click", () => store.setMode(btn.dataset.mode));
    });

    store.subscribe("mode:changed", (mode) => {
        segmentedButtons.forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
        // Lets CSS show/hide the sign-only property sections.
        document.querySelector(".app-container").dataset.mode = mode;
        signControlsCard.classList.add("hidden");
        if (textControlsCard) textControlsCard.classList.add("hidden");
        if (mergeControlsCard) mergeControlsCard.classList.add("hidden");
        duplicateControlsCard.classList.add("hidden");
        cloneControlsCard.classList.add("hidden");
        if (removeControlsCard) removeControlsCard.classList.add("hidden");

        if (documentUploadCard) documentUploadCard.classList.remove("hidden");

        // Merge mode borrows the stage for its queue; every other mode shows the open document.
        if (mode !== "merge") restoreDocumentStage();

        if (mode === "sign") {
            signControlsCard.classList.remove("hidden");
            if (textControlsCard) textControlsCard.classList.remove("hidden");
            actionBtnText.textContent = "Save";
            renderStageSignatures();
        } else if (mode === "merge") {
            if (mergeControlsCard) mergeControlsCard.classList.remove("hidden");
            actionBtnText.textContent = "Save";
            clearStageOverlays();
            updateMergedStagePreview(store.state.merge.files);
        } else if (mode === "duplicate") {
            duplicateControlsCard.classList.remove("hidden");
            actionBtnText.textContent = "Save";
            clearStageOverlays();
        } else if (mode === "clone") {
            cloneControlsCard.classList.remove("hidden");
            actionBtnText.textContent = "Save";
            clearStageOverlays();
        } else if (mode === "remove") {
            if (removeControlsCard) removeControlsCard.classList.remove("hidden");
            actionBtnText.textContent = "Save";
            clearStageOverlays();
        }
        syncRemoveMarks();
        updateSaveBtn();
    });

    // --- File Upload & Document Subscriptions ---
    dropzone.addEventListener("click", () => pdfFileInput.click());
    dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.classList.add("dragover");
    });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
    dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.classList.remove("dragover");
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            handleFileUpload(e.dataTransfer.files[0]);
        }
    });

    pdfFileInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) {
            handleFileUpload(e.target.files[0]);
        }
    });

    removeDocBtn.addEventListener("click", () => store.resetDocument());

    pdfPasswordInput.addEventListener("change", () => {
        const file = store.state.document.fileObj || pendingUploadFile;
        if (file) {
            handleFileUpload(file);
        }
    });

    // Holds the raw File across an "enter password" retry. store.setDocument() (which is what
    // normally remembers the file as document.fileObj) is never called for an encrypted PDF until
    // the password succeeds, so without this the retry request had no file to resend and typing
    // the correct password silently did nothing.
    let pendingUploadFile = null;

    // --- "Opening file…" indicator ---
    // On the hosted app the upload plus page rendering can take several seconds, so show the
    // customer that something is happening: a card over the canvas with upload progress, and
    // the sidebar's open box switches to a busy state.
    const stageLoadingNotice = document.getElementById("stageLoadingNotice");
    const stageLoadingName = document.getElementById("stageLoadingName");
    const stageLoadingDetail = document.getElementById("stageLoadingDetail");
    const stageLoadingBar = document.getElementById("stageLoadingBar");
    const dropTitle = dropzone.querySelector(".drop-title");
    const dropSubtitle = dropzone.querySelector(".drop-subtitle");
    const dropTitleIdle = dropTitle ? dropTitle.textContent : "";
    const dropSubtitleIdle = dropSubtitle ? dropSubtitle.textContent : "";

    function setOpenProgress(detail, fraction) {
        stageLoadingDetail.textContent = detail;
        // null = unknown length: the bar sweeps instead of filling
        stageLoadingBar.parentElement.classList.toggle("indeterminate", fraction == null);
        stageLoadingBar.style.width = fraction == null ? "" : `${Math.round(fraction * 100)}%`;
    }

    function showOpenLoading(file) {
        stageLoadingName.textContent = file.name;
        setOpenProgress("Uploading…", 0);
        stageLoadingNotice.classList.remove("hidden");
        stageLoadingNotice.parentElement.classList.add("is-opening");
        dropzone.classList.add("is-loading");
        if (dropTitle) dropTitle.textContent = "Opening…";
        if (dropSubtitle) dropSubtitle.textContent = file.name;
    }

    function hideOpenLoading() {
        stageLoadingNotice.classList.add("hidden");
        stageLoadingNotice.parentElement.classList.remove("is-opening");
        dropzone.classList.remove("is-loading");
        if (dropTitle) dropTitle.textContent = dropTitleIdle;
        if (dropSubtitle) dropSubtitle.textContent = dropSubtitleIdle;
    }

    // XMLHttpRequest rather than fetch() because only XHR reports upload progress.
    let activeOpenRequest = null;
    function postWithUploadProgress(url, formData, onUploadProgress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("POST", url);
            xhr.responseType = "json";
            xhr.upload.onprogress = (e) => onUploadProgress(e.lengthComputable ? e.loaded / e.total : null);
            xhr.upload.onload = () => onUploadProgress(1, true);
            xhr.onload = () => {
                if (xhr.response && typeof xhr.response === "object") resolve(xhr.response);
                else reject(new Error(`server responded ${xhr.status}`));
            };
            xhr.onerror = () => reject(new Error("network error — check your connection"));
            xhr.onabort = () => reject(Object.assign(new Error("aborted"), { aborted: true }));
            xhr.send(formData);
            activeOpenRequest = xhr;
        });
    }

    function handleFileUpload(file) {
        const ext = fileExtension(file.name);
        const isPdf = !ext || ext === ".pdf";
        showStatus(null);
        // Picking another file while one is still opening replaces it.
        if (activeOpenRequest) activeOpenRequest.abort();
        showOpenLoading(file);
        const formData = new FormData();
        formData.append("file", file);
        if (pdfPasswordInput.value) {
            formData.append("password", pdfPasswordInput.value);
        }

        postWithUploadProgress("/api/inspect-pdf", formData, (fraction, done) => {
            if (done) {
                setOpenProgress(isPdf ? "Preparing pages…" : "Converting to PDF…", null);
            } else {
                setOpenProgress(fraction == null ? "Uploading…" : `Uploading… ${Math.round(fraction * 100)}%`, fraction);
            }
        })
        .then(data => {
            activeOpenRequest = null;
            hideOpenLoading();
            if (data.error) {
                if (data.is_encrypted) {
                    passwordSection.classList.remove("hidden");
                    pendingUploadFile = file;
                }
                showStatus(data.error, "error");
                return;
            }
            pendingUploadFile = null;
            showStatus(null);

            store.setDocument({
                fileId: data.file_id,
                fileObj: file,
                filename: file.name,
                totalPages: data.total_pages,
                isEncrypted: data.is_encrypted,
                sourceKind: data.source_kind || "pdf",
                currentPage: 1,
                pagePreviews: data.page_previews,
                pageDimensions: data.page_dimensions
            });

            if (store.state.currentMode === "merge") {
                const existing = store.state.merge.files.find(f => f.fileId === data.file_id || f.filename === file.name);
                if (!existing) {
                    store.addMergeFile({
                        fileId: data.file_id || null,
                        fileObj: file,
                        filename: file.name,
                        totalPages: data.total_pages || 0,
                        isEncrypted: !!data.is_encrypted,
                        password: pdfPasswordInput.value || "",
                        pagesSpec: "",
                        pagePreviews: data.page_previews || []
                    });
                }
            }
        })
        .catch(err => {
            if (err.aborted) return;  // superseded by a newer pick, which owns the indicator
            activeOpenRequest = null;
            hideOpenLoading();
            showStatus(`Couldn't open ${file.name}: ${err.message}`, "error");
        });
    }

    // --- Save Button State Helper ---
    function updateSaveBtn() {
        const doc = store.state.document;
        const mode = store.state.currentMode;
        const hasDoc = !!(doc && (doc.filename || doc.fileId || doc.fileObj));
        let hasEdits = false;

        if (mode === "sign") {
            hasEdits = hasDoc && store.state.signature.activeSignaturesOnDoc && store.state.signature.activeSignaturesOnDoc.length > 0;
        } else if (mode === "merge") {
            hasEdits = store.state.merge.files && store.state.merge.files.length > 0;
        } else if (mode === "remove") {
            hasEdits = hasDoc && !removeSpecError && pagesToRemove.size > 0 && pagesToRemove.size < (doc.totalPages || 0);
        } else {
            // duplicate / clone just need a doc
            hasEdits = hasDoc;
        }

        processActionBtn.disabled = !hasEdits;
    }

    // --- Custom Output Filename Input Listener ---
    if (customOutputFilenameInput) {
        customOutputFilenameInput.addEventListener("input", (e) => {
            store.setCustomOutputFilename(e.target.value);
        });
    }

    // --- Merge Mode Dropzone & Queue Event Listeners ---
    if (mergeDropzone && mergeFileInput) {
        mergeDropzone.addEventListener("click", () => mergeFileInput.click());
        mergeDropzone.addEventListener("dragover", (e) => {
            e.preventDefault();
            mergeDropzone.classList.add("dragover");
        });
        mergeDropzone.addEventListener("dragleave", () => mergeDropzone.classList.remove("dragover"));
        mergeDropzone.addEventListener("drop", (e) => {
            e.preventDefault();
            mergeDropzone.classList.remove("dragover");
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                handleMergeFilesUpload(Array.from(e.dataTransfer.files));
            }
        });
        mergeFileInput.addEventListener("change", (e) => {
            if (e.target.files && e.target.files.length > 0) {
                handleMergeFilesUpload(Array.from(e.target.files));
                mergeFileInput.value = "";
            }
        });
    }

    function handleMergeFilesUpload(filesList) {
        // Merge adds arrive in the queue one by one; say they're on the way.
        let remaining = filesList.filter(isOpenableDocument).length;
        if (remaining) {
            mergeDropzone.classList.add("is-loading");
            showStatus(`Adding ${remaining} file${remaining > 1 ? "s" : ""}…`, "info");
        }
        const oneDone = () => {
            if (--remaining > 0) return;
            mergeDropzone.classList.remove("is-loading");
            if (statusAlert.classList.contains("info")) showStatus(null);
        };
        filesList.forEach(file => {
            if (!isOpenableDocument(file)) {
                showStatus(`Can't open ${file.name}: unsupported file type.`, "error");
                return;
            }
            const formData = new FormData();
            formData.append("file", file);
            fetch("/api/inspect-pdf", {
                method: "POST",
                body: formData
            })
            .then(res => res.json())
            .then(data => {
                if (data.error && !data.is_encrypted) {
                    showStatus(data.error, "error");
                    return;
                }
                store.addMergeFile({
                    fileId: data.file_id || null,
                    fileObj: file,
                    filename: file.name,
                    totalPages: data.total_pages || 0,
                    isEncrypted: !!data.is_encrypted,
                    password: "",
                    pagesSpec: "",
                    pagePreviews: data.page_previews || []
                });
            })
            .catch(err => {
                showStatus(err.message, "error");
            })
            .finally(oneDone);
        });
    }

    store.subscribe("merge:files_updated", (files) => {
        renderMergeFileList(files);
        updateSaveBtn();
        updateMergedStagePreview(files);
    });

    let draggedMergeItemIdx = null;

    function renderMergeFileList(files) {
        if (!mergeFileList) return;
        mergeFileList.innerHTML = "";
        if (!files || files.length === 0) {
            mergeFileList.innerHTML = `<p class="empty-list-notice" style="font-size: 0.72rem; color: var(--text-secondary); text-align: center; padding: 10px 0;">No PDFs added yet. Drop or select PDF files to merge.</p>`;
            return;
        }

        files.forEach((fileItem, idx) => {
            const itemEl = document.createElement("div");
            itemEl.className = "merge-file-item";
            itemEl.draggable = true;
            itemEl.dataset.id = fileItem.id;
            itemEl.dataset.index = idx;

            const thumbSrc = (fileItem.pagePreviews && fileItem.pagePreviews[0]) ? fileItem.pagePreviews[0] : "";
            const thumbHtml = thumbSrc ? `<img src="${thumbSrc}" class="merge-file-thumb" alt="thumb">` : `<div class="merge-file-icon">📄</div>`;

            itemEl.innerHTML = `
                <div class="merge-item-drag-handle" title="Drag to reorder (Pos #${idx + 1})">
                    <span class="merge-pos-badge">#${idx + 1}</span>
                    <span class="drag-dots">⋮⋮</span>
                </div>
                ${thumbHtml}
                <div class="merge-item-info">
                    <div class="merge-item-header">
                        <span class="merge-item-title" title="${fileItem.filename}">${fileItem.filename}</span>
                        <span class="merge-item-meta">${fileItem.totalPages} page${fileItem.totalPages !== 1 ? 's' : ''} ${fileItem.isEncrypted ? '🔐' : ''}</span>
                    </div>
                    ${fileItem.isEncrypted ? `
                        <input type="password" class="apple-input small margin-top-xs merge-pwd-input" placeholder="Password required..." value="${fileItem.password || ''}">
                    ` : ''}
                    <div class="margin-top-xs">
                        <input type="text" class="apple-input small merge-spec-input" placeholder="Page range e.g. 1-3 (optional)" value="${fileItem.pagesSpec || ''}">
                    </div>
                </div>
                <div class="merge-item-actions">
                    <button class="merge-btn-order move-up-btn" title="Move Up" ${idx === 0 ? 'disabled' : ''}>▲</button>
                    <button class="merge-btn-order move-down-btn" title="Move Down" ${idx === files.length - 1 ? 'disabled' : ''}>▼</button>
                    <button class="merge-btn-remove remove-merge-btn" title="Remove PDF">✕</button>
                </div>
            `;

            // HTML5 Drag and Drop Event Listeners
            itemEl.addEventListener("dragstart", (e) => {
                draggedMergeItemIdx = idx;
                itemEl.classList.add("dragging");
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", idx);
            });

            itemEl.addEventListener("dragend", () => {
                itemEl.classList.remove("dragging");
                document.querySelectorAll(".merge-file-item").forEach(el => el.classList.remove("drag-over"));
                draggedMergeItemIdx = null;
            });

            itemEl.addEventListener("dragover", (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                itemEl.classList.add("drag-over");
            });

            itemEl.addEventListener("dragleave", () => {
                itemEl.classList.remove("drag-over");
            });

            itemEl.addEventListener("drop", (e) => {
                e.preventDefault();
                itemEl.classList.remove("drag-over");
                if (draggedMergeItemIdx !== null && draggedMergeItemIdx !== idx) {
                    store.moveMergeFile(draggedMergeItemIdx, idx);
                }
            });

            const moveUpBtn = itemEl.querySelector(".move-up-btn");
            const moveDownBtn = itemEl.querySelector(".move-down-btn");
            const removeBtn = itemEl.querySelector(".remove-merge-btn");
            const pwdInput = itemEl.querySelector(".merge-pwd-input");
            const specInput = itemEl.querySelector(".merge-spec-input");

            if (moveUpBtn) moveUpBtn.addEventListener("click", () => store.moveMergeFile(idx, idx - 1));
            if (moveDownBtn) moveDownBtn.addEventListener("click", () => store.moveMergeFile(idx, idx + 1));
            if (removeBtn) removeBtn.addEventListener("click", () => store.removeMergeFile(fileItem.id));

            if (pwdInput) {
                pwdInput.addEventListener("input", (e) => store.updateMergeFile(fileItem.id, { password: e.target.value }));
            }
            if (specInput) {
                specInput.addEventListener("input", (e) => store.updateMergeFile(fileItem.id, { pagesSpec: e.target.value }));
            }

            mergeFileList.appendChild(itemEl);
        });
    }


    function restoreDocumentStage() {
        const doc = store.state.document;
        if (doc.totalPages) {
            renderStagePage(doc.currentPage || 1);  // page:changed redraws the page, counts and thumbnails
        } else {
            emptyStageNotice.classList.remove("hidden");
            pdfCanvasContainer.classList.add("hidden");
            thumbnailRibbon.classList.add("hidden");
            currentPageNumEl.textContent = "1";
            totalPagesNumEl.textContent = "1";
        }
    }

    function updateMergedStagePreview(files) {
        if (store.state.currentMode !== "merge") return;
        if (!files || files.length === 0) {
            emptyStageNotice.classList.remove("hidden");
            pdfCanvasContainer.classList.add("hidden");
            thumbnailRibbon.classList.add("hidden");
            return;
        }
        const firstFile = files[0];
        if (firstFile && firstFile.pagePreviews && firstFile.pagePreviews.length > 0) {
            emptyStageNotice.classList.add("hidden");
            pdfCanvasContainer.classList.remove("hidden");
            thumbnailRibbon.classList.remove("hidden");
            pdfPageImg.src = firstFile.pagePreviews[0];
            currentPageNumEl.textContent = "1";
            const totalMergedPages = files.reduce((acc, f) => acc + (f.totalPages || 0), 0);
            totalPagesNumEl.textContent = totalMergedPages;
        }
    }


    store.subscribe("document:loaded", (doc) => {
        docName.textContent = doc.filename;
        const from = doc.sourceKind && doc.sourceKind !== "pdf" ? ` · from ${fileExtension(doc.filename).slice(1).toUpperCase()}` : "";
        docMeta.textContent = `${doc.totalPages} page${doc.totalPages > 1 ? 's' : ''}${from}`;
        dropzone.classList.add("hidden");
        docInfoCard.classList.remove("hidden");
        if (!doc.isEncrypted) {
            passwordSection.classList.add("hidden");
        }

        setPagesToRemove(new Set(), { fromInput: false });
        renderStagePage(1);
        renderThumbnails();
        updateSaveBtn();
    });

    store.subscribe("document:reset", () => {
        pendingUploadFile = null;
        if (activeOpenRequest) activeOpenRequest.abort();
        activeOpenRequest = null;
        hideOpenLoading();
        pdfFileInput.value = "";
        pdfPasswordInput.value = "";
        docInfoCard.classList.add("hidden");
        passwordSection.classList.add("hidden");
        dropzone.classList.remove("hidden");
        pdfCanvasContainer.classList.add("hidden");
        thumbnailRibbon.classList.add("hidden");
        emptyStageNotice.classList.remove("hidden");
        clearStageOverlays();
        setPagesToRemove(new Set(), { fromInput: false });
        updateSaveBtn();
    });

    // --- Page Navigation & Stage Rendering ---
    function renderStagePage(pageNum) {
        const doc = store.state.document;
        if (pageNum < 1 || pageNum > doc.totalPages) return;
        store.setCurrentPage(pageNum);
    }

    store.subscribe("page:changed", (pageNum) => {
        const doc = store.state.document;
        currentPageNumEl.textContent = pageNum;
        totalPagesNumEl.textContent = doc.totalPages;

        document.querySelectorAll(".current-page-num").forEach(el => el.textContent = pageNum);

        prevPageBtn.disabled = pageNum <= 1;
        nextPageBtn.disabled = pageNum >= doc.totalPages;

        emptyStageNotice.classList.add("hidden");
        pdfCanvasContainer.classList.remove("hidden");
        thumbnailRibbon.classList.remove("hidden");

        pdfPageImg.onload = () => {
            renderStageSignatures();
        };
        loadPagePreview(pageNum).then(src => {
            // Ignore a slow response for a page the user has already left
            if (src && store.state.document.currentPage === pageNum) pdfPageImg.src = src;
        });

        document.querySelectorAll(".thumb-card").forEach((card, idx) => {
            card.classList.toggle("active", idx === pageNum - 1);
        });
        syncRemoveMarks();
    });

    // Only the first pages arrive with the upload; the rest are rendered on demand and cached.
    const pagePreviewRequests = new Map();
    function loadPagePreview(pageNum) {
        const doc = store.state.document;
        if (doc.pagePreviews[pageNum - 1]) return Promise.resolve(doc.pagePreviews[pageNum - 1]);
        const key = `${doc.fileId}:${pageNum}`;
        if (pagePreviewRequests.has(key)) return pagePreviewRequests.get(key);

        const formData = new FormData();
        formData.append("file_id", doc.fileId);
        formData.append("page", pageNum);
        if (pdfPasswordInput.value) formData.append("password", pdfPasswordInput.value);
        const request = fetch("/api/page-preview", { method: "POST", body: formData })
            .then(res => res.json())
            .then(data => {
                if (data.error) throw new Error(data.error);
                // The document may have been closed or replaced meanwhile
                if (store.state.document.fileId === doc.fileId) store.state.document.pagePreviews[pageNum - 1] = data.preview;
                return data.preview;
            })
            .catch(err => {
                showStatus(`Couldn't load page ${pageNum}: ${err.message}`, "error");
                return null;
            })
            .finally(() => pagePreviewRequests.delete(key));
        pagePreviewRequests.set(key, request);
        return request;
    }

    prevPageBtn.addEventListener("click", () => renderStagePage(store.state.document.currentPage - 1));
    nextPageBtn.addEventListener("click", () => renderStagePage(store.state.document.currentPage + 1));

    // Fills in thumbnails of not-yet-rendered pages as they scroll into view
    const thumbObserver = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            thumbObserver.unobserve(entry.target);
            const img = entry.target.querySelector("img");
            loadPagePreview(Number(entry.target.dataset.page)).then(src => { if (src) img.src = src; });
        });
    }, { root: thumbnailRibbon, rootMargin: "200px" }) : null;

    function renderThumbnails() {
        thumbnailRibbon.innerHTML = "";
        if (thumbObserver) thumbObserver.disconnect();
        const doc = store.state.document;
        for (let idx = 0; idx < doc.totalPages; idx++) {
            const card = document.createElement("div");
            card.className = `thumb-card ${idx === 0 ? 'active' : ''}`;
            card.dataset.page = idx + 1;
            card.innerHTML = `<span class="thumb-img"><img alt=""></span><span class="thumb-label">Page ${idx + 1}</span>`
                + `<button type="button" class="thumb-remove-btn" aria-pressed="false" title="Remove page ${idx + 1}">`
                + `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
            const src = doc.pagePreviews[idx];
            if (src) card.querySelector("img").src = src;
            else if (thumbObserver) thumbObserver.observe(card);
            card.addEventListener("click", () => renderStagePage(idx + 1));
            card.querySelector(".thumb-remove-btn").addEventListener("click", (e) => {
                e.stopPropagation();  // marking a page shouldn't also jump to it
                toggleRemovePage(idx + 1);
            });
            thumbnailRibbon.appendChild(card);
        }
        syncRemoveMarks();
    }

    // --- Remove Pages ---
    // Reads "2, 5-7" into a Set of page numbers. Unlike the server's parser this tolerates
    // spaces, repeats and reversed ranges ("7-5"), since it runs on every keystroke.
    function parseRemoveSpec(text, totalPages) {
        const pages = new Set();
        for (const raw of text.split(",")) {
            const part = raw.trim();
            if (!part) continue;
            const m = part.match(/^(\d+)\s*(?:-\s*(\d+))?$/);
            if (!m) throw new Error(`"${part}" isn't a page number or range`);
            let a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
            if (a > b) [a, b] = [b, a];
            if (a < 1 || b > totalPages) throw new Error(`This document has pages 1–${totalPages}`);
            for (let n = a; n <= b; n++) pages.add(n);
        }
        return pages;
    }

    // The shortest spec for a set of pages: {2,5,6,7} -> "2, 5-7"
    function formatRemoveSpec(pages) {
        const sorted = [...pages].sort((a, b) => a - b);
        const parts = [];
        for (let i = 0; i < sorted.length; i++) {
            const start = sorted[i];
            while (i + 1 < sorted.length && sorted[i + 1] === sorted[i] + 1) i++;
            parts.push(start === sorted[i] ? `${start}` : `${start}-${sorted[i]}`);
        }
        return parts.join(", ");
    }

    function setPagesToRemove(pages, { fromInput }) {
        pagesToRemove = pages;
        removeSpecError = "";
        // While the user is typing, leave their text alone; otherwise show the tidy form.
        if (!fromInput && removePagesInput) removePagesInput.value = formatRemoveSpec(pages);
        syncRemoveMarks();
        updateSaveBtn();
    }

    function toggleRemovePage(pageNum) {
        const next = new Set(pagesToRemove);
        if (next.has(pageNum)) next.delete(pageNum); else next.add(pageNum);
        setPagesToRemove(next, { fromInput: false });
    }

    function syncRemoveMarks() {
        const inRemoveMode = store.state.currentMode === "remove";
        const total = store.state.document.totalPages || 0;
        document.querySelectorAll("#thumbnailRibbon .thumb-card").forEach(card => {
            const n = Number(card.dataset.page);
            const marked = inRemoveMode && pagesToRemove.has(n);
            card.classList.toggle("marked-remove", marked);
            const btn = card.querySelector(".thumb-remove-btn");
            if (btn) {
                btn.setAttribute("aria-pressed", marked ? "true" : "false");
                const tip = marked ? `Keep page ${n}` : `Remove page ${n}`;
                // tooltips.js keeps the text in data-tip while hovered and in title otherwise
                if (btn.hasAttribute("title") || !btn.dataset.tipFromTitle) btn.title = tip;
                if (btn.dataset.tipFromTitle) btn.dataset.tip = tip;
                btn.setAttribute("aria-label", tip);
            }
        });
        const current = store.state.document.currentPage || 1;
        pdfCanvasContainer.classList.toggle("marked-remove", inRemoveMode && pagesToRemove.has(current));

        if (!removeSummary) return;
        if (removeCurrentPageBtn) {
            removeCurrentPageBtn.textContent = pagesToRemove.has(current) ? `Keep page ${current}` : `Remove page ${current}`;
            removeCurrentPageBtn.disabled = !total;
        }
        if (removeClearBtn) removeClearBtn.disabled = pagesToRemove.size === 0;
        removeSummary.classList.toggle("is-error", !!removeSpecError || (total > 0 && pagesToRemove.size >= total));
        if (removeSpecError) {
            removeSummary.textContent = removeSpecError;
        } else if (!total) {
            removeSummary.textContent = "Open a document first.";
        } else if (pagesToRemove.size === 0) {
            removeSummary.textContent = `No pages chosen. All ${total} page${total !== 1 ? "s" : ""} will be kept.`;
        } else if (pagesToRemove.size >= total) {
            removeSummary.textContent = "That's every page. Keep at least one.";
        } else {
            const kept = total - pagesToRemove.size;
            removeSummary.textContent = `Removing ${pagesToRemove.size} page${pagesToRemove.size !== 1 ? "s" : ""}, keeping ${kept} of ${total}.`;
        }
    }

    if (removePagesInput) {
        removePagesInput.addEventListener("input", () => {
            const total = store.state.document.totalPages || 0;
            try {
                setPagesToRemove(parseRemoveSpec(removePagesInput.value, total), { fromInput: true });
            } catch (err) {
                removeSpecError = err.message;
                syncRemoveMarks();
                updateSaveBtn();
            }
        });
        // Tidy the text ("7-5,2" -> "2, 5-7") once the user is done with the field.
        removePagesInput.addEventListener("blur", () => {
            if (!removeSpecError) removePagesInput.value = formatRemoveSpec(pagesToRemove);
        });
    }
    if (removeCurrentPageBtn) {
        removeCurrentPageBtn.addEventListener("click", () => toggleRemovePage(store.state.document.currentPage || 1));
    }
    if (removeClearBtn) {
        removeClearBtn.addEventListener("click", () => setPagesToRemove(new Set(), { fromInput: false }));
    }
    // Delete / Backspace marks or unmarks the page on screen; arrow keys move between pages.
    document.addEventListener("keydown", (e) => {
        if (store.state.currentMode !== "remove" || !store.state.document.totalPages) return;
        const el = document.activeElement;
        if (el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable)) return;
        if (document.querySelector(".apple-modal-backdrop:not(.hidden)")) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === "Delete" || e.key === "Backspace") {
            e.preventDefault();
            toggleRemovePage(store.state.document.currentPage || 1);
        }
    });

    // CSS px (pre-stage-zoom) per PDF point. Overlay elements are positioned in this space via
    // plain `left`/`top`/`width`/`height`, and the stage's zoom transform (see setStageZoom) then
    // scales that whole layer for display along with everything else in it — so this must stay
    // based on `clientWidth`, which (unlike getBoundingClientRect) ignores CSS transforms.
    // For converting a real on-screen point (a mouse event's clientX/clientY) into PDF-point
    // space, use screenToDocument() instead, which accounts for the current zoom.
    function getScaleFactor() {
        const doc = store.state.document;
        if (!doc.pageDimensions.length || !pdfPageImg.clientWidth) return 1.0;
        const pageDim = doc.pageDimensions[doc.currentPage - 1] || doc.pageDimensions[0];
        return pdfPageImg.clientWidth / pageDim.width;
    }

    // --- Permanent Multi-Signature Library Tray & Drag-and-Drop ---
    const signatureTrayContainer = document.getElementById("signatureTrayContainer");
    const stampBanner = document.getElementById("stampBanner");
    const stopStampBtn = document.getElementById("stopStampBtn");
    const signatureGhostCursor = document.getElementById("signatureGhostCursor");
    const ghostSigImg = document.getElementById("ghostSigImg");

    let isStampModeActive = false;
    let draggedSigUrl = null;

    function setStampMode(active) {
        if (active) setInkTool(null);
        isStampModeActive = active;
        if (stageViewport) {
            stageViewport.classList.toggle("stamp-active", active);
        }
        if (stampBanner) {
            stampBanner.classList.toggle("hidden", !active);
        }
        if (signatureGhostCursor) {
            signatureGhostCursor.classList.toggle("hidden", !active);
        }
        renderSignatureTray();
        if (typeof syncToolbar === "function") syncToolbar();
    }

    if (stopStampBtn) {
        stopStampBtn.addEventListener("click", () => setStampMode(false));
    }

    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && isStampModeActive) {
            setStampMode(false);
        }
    });

    // Follow Mouse Cursor for Figma Ghost Stamp
    window.addEventListener("mousemove", (e) => {
        if (isStampModeActive && signatureGhostCursor) {
            signatureGhostCursor.style.left = `${e.clientX}px`;
            signatureGhostCursor.style.top = `${e.clientY}px`;
        }
    });

    // Render Draggable & Clickable Signature Tray
    function renderSignatureTray() {
        if (!signatureTrayContainer) return;
        const savedSignatures = store.state.signature.savedSignatures;

        if (!savedSignatures || savedSignatures.length === 0) {
            signatureTrayContainer.innerHTML = `<div class="empty-tray-notice">No signatures yet.</div>`;
            return;
        }

        signatureTrayContainer.innerHTML = "";
        savedSignatures.forEach((item, index) => {
            const isCarrying = isStampModeActive && store.state.signature.activeDataUrl === item.dataUrl;
            const card = document.createElement("div");
            card.className = `tray-sig-card ${isCarrying ? 'active-carrying' : ''}`;
            card.draggable = true;
            card.dataset.id = item.id;

            card.innerHTML = `
                <div class="tray-sig-left">
                    <span class="tray-sig-drag-handle" title="Drag onto PDF">⋮⋮</span>
                    <div class="tray-sig-thumb">
                        <img src="${item.dataUrl}" alt="Signature ${index + 1}">
                    </div>
                </div>
                <button class="overlay-action-btn btn-remove small" title="Delete">✕</button>
            `;

            // HTML5 Drag Event Handlers (Supports PDF drop + Tray Reordering)
            card.addEventListener("dragstart", (e) => {
                draggedSigUrl = item.dataUrl;
                e.dataTransfer.setData("text/plain", item.dataUrl);
                e.dataTransfer.setData("text/tray-index", index.toString());
                e.dataTransfer.effectAllowed = "copyMove";
                card.classList.add("dragging-source");

                // Hide floating stamp ghost cursor so it doesn't double render
                if (signatureGhostCursor) signatureGhostCursor.classList.add("hidden");

                // Set clean drag image of the signature thumbnail only
                const thumbImg = card.querySelector(".tray-sig-thumb img");
                if (thumbImg && e.dataTransfer.setDragImage) {
                    e.dataTransfer.setDragImage(thumbImg, thumbImg.clientWidth / 2, thumbImg.clientHeight / 2);
                }
            });

            card.addEventListener("dragend", () => {
                draggedSigUrl = null;
                card.classList.remove("dragging-source");
                document.querySelectorAll(".tray-sig-card").forEach(c => c.classList.remove("drag-over-target"));
                if (isStampModeActive && signatureGhostCursor) {
                    signatureGhostCursor.classList.remove("hidden");
                }
            });

            card.addEventListener("dragover", (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                card.classList.add("drag-over-target");
            });

            card.addEventListener("dragleave", () => {
                card.classList.remove("drag-over-target");
            });

            card.addEventListener("drop", (e) => {
                card.classList.remove("drag-over-target");
                const fromIdxStr = e.dataTransfer.getData("text/tray-index");
                if (fromIdxStr !== "") {
                    const fromIdx = parseInt(fromIdxStr);
                    if (!isNaN(fromIdx) && fromIdx !== index) {
                        e.stopPropagation();
                        store.reorderSignaturesInLibrary(fromIdx, index);
                    }
                }
            });

            // Click Handler for Stamp Carrying
            card.addEventListener("click", (e) => {
                if (e.target.closest(".btn-remove")) {
                    store.deleteSignatureFromLibrary(item.id);
                    return;
                }
                store.setActiveSignature(item.dataUrl);
                setStampMode(true);
            });

            signatureTrayContainer.appendChild(card);
        });
    }


    store.subscribe("signature:library_updated", () => renderSignatureTray());

    // Canvas Drop & Click Handlers for Multi-Signature Placement
    if (pdfCanvasContainer) {
        // Drag over PDF page
        pdfCanvasContainer.addEventListener("dragover", (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
        });

        // Drop Signature onto PDF Page
        pdfCanvasContainer.addEventListener("drop", (e) => {
            e.preventDefault();
            const sigUrl = e.dataTransfer.getData("text/plain") || draggedSigUrl;
            if (!sigUrl) return;

            const dropPos = screenToDocument(e.clientX, e.clientY);
            const sigW = store.state.placement.width || 150;
            const sigH = store.state.placement.height || 60;
            const pdfX = Math.max(0, Math.round(dropPos.x - sigW / 2));
            const pdfY = Math.max(0, Math.round(dropPos.y - sigH / 2));

            store.addSignatureToDoc(sigUrl, {
                page: store.state.document.currentPage,
                x: pdfX,
                y: pdfY,
                width: sigW,
                height: sigH
            });

            store.setActiveSignature(sigUrl);
        });

        // Click Stamping
        pdfCanvasContainer.addEventListener("click", (e) => {
            if (!isStampModeActive || !store.state.signature.activeDataUrl) return;
            if (e.target.closest(".signature-overlay")) return;

            const clickPos = screenToDocument(e.clientX, e.clientY);
            const sigW = store.state.placement.width || 150;
            const sigH = store.state.placement.height || 60;
            const pdfX = Math.max(0, Math.round(clickPos.x - sigW / 2));
            const pdfY = Math.max(0, Math.round(clickPos.y - sigH / 2));

            store.addSignatureToDoc(store.state.signature.activeDataUrl, {
                page: store.state.document.currentPage,
                x: pdfX,
                y: pdfY,
                width: sigW,
                height: sigH
            });
        });
    }

    store.subscribe("signature:active", (dataUrl) => {
        if (ghostSigImg) ghostSigImg.src = dataUrl;
        renderSignatureTray();
    });


    // --- Coordinate System Transformations ---
    // Converts a viewport point (a mouse/drop event's clientX/clientY) into PDF-point space on the
    // current page. This must derive its scale from the SAME (post-zoom) rect it reads the offset
    // from: getBoundingClientRect() reflects the stage's current CSS zoom, but getScaleFactor()
    // deliberately does not (see its comment), so mixing the two here used to send drops, clicks
    // and drags to the wrong spot on the page at any zoom level other than 100%.
    function screenToDocument(clientX, clientY) {
        const doc = store.state.document;
        const pageDim = doc.pageDimensions[doc.currentPage - 1] || doc.pageDimensions[0];
        const rect = pdfPageImg.getBoundingClientRect();
        const scale = (pageDim && rect.width) ? rect.width / pageDim.width : getScaleFactor();
        return {
            x: (clientX - rect.left) / scale,
            y: (clientY - rect.top) / scale
        };
    }

    function documentToLocal(docX, docY, center, angleRad) {
        const dx = docX - center.x;
        const dy = docY - center.y;
        const cosA = Math.cos(-angleRad);
        const sinA = Math.sin(-angleRad);
        return {
            x: dx * cosA - dy * sinA,
            y: dx * sinA + dy * cosA
        };
    }

    function localToDocument(localX, localY, center, angleRad) {
        const cosA = Math.cos(angleRad);
        const sinA = Math.sin(angleRad);
        return {
            x: center.x + (localX * cosA - localY * sinA),
            y: center.y + (localX * sinA + localY * cosA)
        };
    }

    function clearStageOverlays() {
        const existingOverlays = pdfCanvasContainer.querySelectorAll(".signature-overlay");
        existingOverlays.forEach(el => el.remove());
    }

    function renderStageSignatures() {
        clearStageOverlays();
        if (store.state.currentMode !== "sign") return;

        const doc = store.state.document;
        const activeSigs = store.state.signature.activeSignaturesOnDoc;
        const scale = getScaleFactor();

        activeSigs.forEach((sig) => {
            if (sig.page !== doc.currentPage && signPagesMode.value !== "all") return;

            const overlay = document.createElement("div");
            const isText = sig.type === "text";
            const isInk = sig.type === "ink";
            const isRedact = sig.type === "redact";
            overlay.className = `signature-overlay ${isText ? 'text-overlay' : ''} ${isInk ? 'ink-overlay' : ''} ${isRedact ? 'redact-overlay' : ''} ${sig.confirmed ? 'confirmed' : ''} ${selectedSigId === sig.id ? 'active-selected' : ''}`;
            overlay.dataset.sigId = sig.id;
            overlay.style.left = `${sig.x * scale}px`;
            overlay.style.top = `${sig.y * scale}px`;
            overlay.style.width = `${sig.width * scale}px`;
            overlay.style.height = `${sig.height * scale}px`;
            overlay.style.transform = `rotate(${sig.rotation || 0}deg)`;
            overlay.style.transformOrigin = "center center";
            overlay.style.opacity = sig.opacity !== undefined ? sig.opacity : 1.0;
            overlay.style.zIndex = sig.zIndex || 1;

            overlay.innerHTML = `
                <div class="rot-live-tooltip hidden">0°</div>
                <div class="overlay-inner">
                    ${isText ? buildTextSvg(sig) : (isInk ? buildInkSvg(sig) : (isRedact ? buildRedactFill(sig) : `<img src="${sig.dataUrl}" alt="Signature">`))}
                </div>
                <!-- Word-style corner rotation: hovering just outside a corner handle (not on it)
                     swaps to a rotate cursor/icon; the handle itself still scales. No handle is
                     shown until hovered -- see attachOverlayDragAndResize() for the drag logic. -->
                <div class="corner-rot-zone rot-nw" data-handle="rot" title="Drag to rotate (hold Shift to snap)"></div>
                <div class="corner-rot-zone rot-ne" data-handle="rot" title="Drag to rotate (hold Shift to snap)"></div>
                <div class="corner-rot-zone rot-sw" data-handle="rot" title="Drag to rotate (hold Shift to snap)"></div>
                <div class="corner-rot-zone rot-se" data-handle="rot" title="Drag to rotate (hold Shift to snap)"></div>
                <div class="resize-handle handle-nw" data-handle="nw"></div>
                <div class="resize-handle handle-n" data-handle="n"></div>
                <div class="resize-handle handle-ne" data-handle="ne"></div>
                <div class="resize-handle handle-w" data-handle="w"></div>
                <div class="resize-handle handle-e" data-handle="e"></div>
                <div class="resize-handle handle-sw" data-handle="sw"></div>
                <div class="resize-handle handle-s" data-handle="s"></div>
                <div class="resize-handle handle-se" data-handle="se"></div>
                <!-- Touch screens have no right-click or Delete key: this opens the item menu.
                     Only shown on the selected item, and only on touch devices (see CSS). -->
                <button type="button" class="overlay-menu-btn" aria-label="Item actions" title="Item actions">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>
                </button>
            `;

            overlay.querySelector(".overlay-menu-btn").addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const r = e.currentTarget.getBoundingClientRect();
                openItemContextMenu(sig.id, r.left, r.bottom + 6);
            });

            if (isText) {
                overlay.addEventListener("dblclick", () => focusTextEditor());
            }

            overlay.addEventListener("contextmenu", (e) => {
                e.preventDefault();
                e.stopPropagation();
                selectedSigId = sig.id;
                syncInspectorInputs(sig);
                renderStageSignatures();
                openItemContextMenu(sig.id, e.clientX, e.clientY);
            });

            attachOverlayDragAndResize(overlay, sig);

            pdfCanvasContainer.appendChild(overlay);
        });
        syncInkPanel();
    }

    // --- Right-Click Item Menu & Keyboard Actions for Placed Items ---
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
    const modKey = isMac ? "⌘" : "Ctrl+";
    let itemContextMenu = null;

    function rotateItem90(id) {
        const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === id);
        if (!sig) return;
        let nextRot = ((sig.rotation || 0) + 90) % 360;
        if (nextRot > 180) nextRot -= 360;
        store.updateSignatureOnDoc(id, { rotation: nextRot }, true);
        syncInspectorInputs(sig);
    }

    function deleteItem(id) {
        if (selectedSigId === id) selectedSigId = null;
        store.removeSignatureFromDoc(id);
    }

    function duplicateItem(id) {
        const copy = store.duplicateSignatureOnDoc(id);
        if (copy) {
            selectedSigId = copy.id;
            syncInspectorInputs(copy);
            renderStageSignatures();
        }
    }

    // --- Copy / Cut / Paste for placed items (signatures, text, pen drawings, check marks) ---
    // An in-app clipboard: a snapshot of the copied item, so it can be pasted any number of times,
    // on any page (or into another document), even after the original is changed or deleted.
    let itemClipboard = null; // { item, pasteCount }
    const toolPasteBtn = document.getElementById("toolPasteBtn");

    function syncPasteButton() {
        if (toolPasteBtn) toolPasteBtn.classList.toggle("hidden", !itemClipboard);
    }

    function copyItem(id, { silent = false } = {}) {
        const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === id);
        if (!sig) return false;
        itemClipboard = { item: JSON.parse(JSON.stringify(sig)), pasteCount: 0 };
        syncPasteButton();
        if (!silent) showStatus(`Copied. Paste with ${isTouchUi() ? "the Paste button" : modKey + "V"}, on any page.`, "success");
        return true;
    }

    function cutItem(id) {
        if (!copyItem(id, { silent: true })) return;
        deleteItem(id);
        showStatus(`Cut. Paste with ${isTouchUi() ? "the Paste button" : modKey + "V"}, on any page.`, "success");
    }

    function isTouchUi() {
        return window.matchMedia("(hover: none), (pointer: coarse)").matches;
    }

    // Pastes the clipboard item onto the current page. With a point (right-click / long-press
    // "Paste here"), it's centered there; otherwise it goes where the original was -- nudged
    // down-right for each paste onto the original's own page, so copies don't stack invisibly.
    function pasteItem(at = null) {
        if (!itemClipboard || store.state.currentMode !== "sign") return null;
        const doc = store.state.document;
        if (!doc.totalPages) {
            showStatus("Open a document first, then paste.", "error");
            return null;
        }
        const src = itemClipboard.item;
        const pageDim = doc.pageDimensions[doc.currentPage - 1] || doc.pageDimensions[0];
        let x, y;
        if (at) {
            const pos = screenToDocument(at.clientX, at.clientY);
            x = pos.x - src.width / 2;
            y = pos.y - src.height / 2;
        } else {
            const nudge = src.page === doc.currentPage ? 12 * (itemClipboard.pasteCount + 1) : 0;
            x = src.x + nudge;
            y = src.y + nudge;
        }
        // Keep it on the page (a different page or document may be smaller).
        x = Math.round(Math.max(0, Math.min(x, pageDim.width - src.width)));
        y = Math.round(Math.max(0, Math.min(y, pageDim.height - src.height)));
        itemClipboard.pasteCount++;

        setInkTool(null);
        const copy = store.pasteItemOnDoc(src, { page: doc.currentPage, x, y });
        if (copy) {
            selectedSigId = copy.id;
            syncInspectorInputs(copy);
            renderStageSignatures();
        }
        return copy;
    }

    function closeItemContextMenu() {
        if (itemContextMenu) {
            itemContextMenu.remove();
            itemContextMenu = null;
        }
    }

    function openItemContextMenu(id, clientX, clientY) {
        const actions = [
            { label: "Copy", shortcut: `${modKey}C`, run: () => copyItem(id) },
            { label: "Cut", shortcut: `${modKey}X`, run: () => cutItem(id) },
            ...(itemClipboard ? [{ label: "Paste", shortcut: `${modKey}V`, run: () => pasteItem() }] : []),
            { label: "Duplicate", shortcut: `${modKey}D`, run: () => duplicateItem(id) },
            { divider: true },
            { label: "Rotate 90°", shortcut: "", run: () => rotateItem90(id) },
            { label: "Bring to Front", shortcut: `${modKey}]`, run: () => store.reorderSignatureOnDoc(id, "front") },
            { label: "Send to Back", shortcut: `${modKey}[`, run: () => store.reorderSignatureOnDoc(id, "back") },
            { divider: true },
            { label: "Delete", shortcut: isMac ? "⌫" : "Del", danger: true, run: () => deleteItem(id) }
        ];
        openContextMenu(actions, clientX, clientY);
    }

    // Right-click / long-press on an empty spot of the page.
    function openPageContextMenu(clientX, clientY) {
        if (!itemClipboard) return;
        openContextMenu([
            { label: "Paste here", shortcut: "", run: () => pasteItem({ clientX, clientY }) },
            { label: "Paste in place", shortcut: `${modKey}V`, run: () => pasteItem() }
        ], clientX, clientY);
    }

    function openContextMenu(actions, clientX, clientY) {
        closeItemContextMenu();
        const menu = document.createElement("div");
        menu.className = "item-context-menu";
        menu.setAttribute("role", "menu");
        actions.forEach(a => {
            if (a.divider) {
                menu.insertAdjacentHTML("beforeend", `<div class="ctx-divider"></div>`);
                return;
            }
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `ctx-item ${a.danger ? "danger" : ""}`;
            btn.setAttribute("role", "menuitem");
            btn.innerHTML = `<span>${a.label}</span><span class="ctx-shortcut">${a.shortcut}</span>`;
            btn.addEventListener("click", (e) => {
                e.stopPropagation();
                closeItemContextMenu();
                a.run();
            });
            menu.appendChild(btn);
        });
        // Keep clicks inside the menu from reaching the stage (pan/deselect) handlers.
        menu.addEventListener("mousedown", (e) => e.stopPropagation());
        menu.addEventListener("pointerdown", (e) => e.stopPropagation());
        menu.addEventListener("contextmenu", (e) => e.preventDefault());

        document.body.appendChild(menu);
        // Keep the menu fully on screen.
        const { width, height } = menu.getBoundingClientRect();
        const left = Math.min(clientX, window.innerWidth - width - 8);
        const top = Math.min(clientY, window.innerHeight - height - 8);
        menu.style.left = `${Math.max(8, left)}px`;
        menu.style.top = `${Math.max(8, top)}px`;
        itemContextMenu = menu;
    }

    window.addEventListener("pointerdown", (e) => {
        if (itemContextMenu && !itemContextMenu.contains(e.target)) closeItemContextMenu();
    });
    window.addEventListener("blur", closeItemContextMenu);
    // Phones resize the viewport when the URL bar shows/hides during a scroll; only a width change
    // (rotation, window resize) should close the menu.
    let lastViewportWidth = window.innerWidth;
    window.addEventListener("resize", () => {
        if (window.innerWidth !== lastViewportWidth) closeItemContextMenu();
        lastViewportWidth = window.innerWidth;
    });

    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && itemContextMenu) {
            closeItemContextMenu();
            return;
        }
        const el = document.activeElement;
        if (el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable)) return;
        if (store.state.currentMode !== "sign") return;
        if (document.querySelector(".apple-modal-backdrop:not(.hidden)")) return;

        const mod = e.metaKey || e.ctrlKey;
        const key = e.key.toLowerCase();
        // Paste works with nothing selected. Leave the browser's own copy alone when the user has
        // highlighted text on the page.
        if (mod && !e.shiftKey && !e.altKey && key === "v" && itemClipboard) {
            e.preventDefault();
            closeItemContextMenu();
            pasteItem();
            return;
        }

        if (!selectedSigId) return;
        if (!store.state.signature.activeSignaturesOnDoc.some(s => s.id === selectedSigId)) return;

        const hasTextSelection = !!(window.getSelection && String(window.getSelection()).trim());
        if (mod && !e.shiftKey && !e.altKey && (key === "c" || key === "x") && !hasTextSelection) {
            e.preventDefault();
            closeItemContextMenu();
            if (key === "c") copyItem(selectedSigId);
            else cutItem(selectedSigId);
            return;
        }

        if (e.key === "Delete" || e.key === "Backspace") {
            e.preventDefault();
            closeItemContextMenu();
            deleteItem(selectedSigId);
        } else if (mod && e.key.toLowerCase() === "d") {
            e.preventDefault();
            duplicateItem(selectedSigId);
        } else if (mod && e.key === "]") {
            e.preventDefault();
            store.reorderSignatureOnDoc(selectedSigId, "front");
        } else if (mod && e.key === "[") {
            e.preventDefault();
            store.reorderSignatureOnDoc(selectedSigId, "back");
        }
    });

    store.subscribe("signatures:doc_updated", () => {
        renderStageSignatures();
        syncTextEditor();
        updateSaveBtn();
    });

    // Attach Microsoft Word-Style Drag, Resize & Rotate to an Overlay Box
    function attachOverlayDragAndResize(overlay, sig) {
        let isDragging = false;
        let isResizing = false;
        let isRotating = false;
        let resizeHandle = null;

        let initX = 0, initY = 0, initW = 0, initH = 0;
        let initRot = 0, startAngle = 0;
        let initFontSize = 0;
        let initCenter = { x: 0, y: 0 };
        let centerScreen = { x: 0, y: 0 };
        let startPointerDoc = { x: 0, y: 0 };

        const liveTooltip = overlay.querySelector(".rot-live-tooltip");

        // Pointer events (not mouse events) so a finger or stylus can move, resize and rotate items
        // too. The default action is cancelled on the compatibility mousedown rather than here, so
        // outside-click listeners on window (font/color pickers, item menu) still see the press.
        overlay.addEventListener("mousedown", (e) => {
            if (e.button === 0 && !e.target.closest(".overlay-menu-btn")) e.preventDefault();
        });

        overlay.addEventListener("pointerdown", (e) => {
            // The touch "more" button opens the item menu on click; it never starts a drag.
            if (e.target.closest(".overlay-menu-btn")) return;
            // A second finger is a pinch (handled by the stage), not a new drag.
            if (isDragging || isResizing || isRotating) return;
            selectedSigId = sig.id;
            syncInspectorInputs(sig);
            // preventDefault() below stops the click from moving focus, so drop focus from any
            // sidebar field explicitly -- otherwise Delete/Backspace would edit that field
            // instead of removing the selected item.
            if (document.activeElement && document.activeElement !== document.body) {
                document.activeElement.blur();
            }

            // Only a primary-button press moves/resizes/rotates; right-click opens the item menu
            // and middle-click falls through to the stage's pan handler.
            if (e.button !== 0) return;

            startPointerDoc = screenToDocument(e.clientX, e.clientY);

            initX = sig.x;
            initY = sig.y;
            initW = sig.width;
            initH = sig.height;
            initRot = sig.rotation || 0;
            initFontSize = sig.fontSize || 0;
            initCenter = { x: initX + initW / 2, y: initY + initH / 2 };

            if (e.target.closest(".corner-rot-zone") || e.target.dataset.handle === "rot") {
                isRotating = true;
                const rect = overlay.getBoundingClientRect();
                centerScreen = {
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2
                };
                startAngle = Math.atan2(e.clientY - centerScreen.y, e.clientX - centerScreen.x) * (180 / Math.PI);
                if (liveTooltip) {
                    liveTooltip.textContent = `${initRot}°`;
                    liveTooltip.classList.remove("hidden");
                }
                e.stopPropagation();
            } else if (e.target.classList.contains("resize-handle")) {
                isResizing = true;
                resizeHandle = e.target.dataset.handle;
            } else {
                isDragging = true;
            }

            activePointerId = e.pointerId;
            window.addEventListener("pointermove", onMouseMove);
            window.addEventListener("pointerup", onMouseUp);
            window.addEventListener("pointercancel", onMouseUp);
        });

        let activePointerId = null;

        const onMouseMove = (e) => {
            if (!isDragging && !isResizing && !isRotating) return;
            if (e.pointerId !== activePointerId) return;
            if (stagePinchActive()) return;
            const scale = getScaleFactor();
            const currPointerDoc = screenToDocument(e.clientX, e.clientY);

            if (isRotating) {
                const currentAngle = Math.atan2(e.clientY - centerScreen.y, e.clientX - centerScreen.x) * (180 / Math.PI);
                const delta = currentAngle - startAngle;
                let deg = initRot + delta;

                if (e.shiftKey) {
                    deg = Math.round(deg / 15) * 15;
                } else {
                    deg = Math.round(deg);
                }

                deg = ((deg % 360) + 360) % 360;
                if (deg > 180) deg -= 360;

                sig.rotation = deg;
                overlay.style.transform = `rotate(${deg}deg)`;
                syncRotationInputs(deg);
                if (liveTooltip) {
                    liveTooltip.textContent = `${deg}°`;
                    liveTooltip.classList.remove("hidden");
                }
            } else if (isDragging) {
                const deltaX = currPointerDoc.x - startPointerDoc.x;
                const deltaY = currPointerDoc.y - startPointerDoc.y;
                let newX = Math.round(Math.max(0, initX + deltaX));
                let newY = Math.round(Math.max(0, initY + deltaY));

                overlay.style.left = `${newX * scale}px`;
                overlay.style.top = `${newY * scale}px`;

                sig.x = newX;
                sig.y = newY;
                if (sigXInput) sigXInput.value = newX;
                if (sigYInput) sigYInput.value = newY;
            } else if (isResizing) {
                const rotRad = (initRot * Math.PI) / 180;
                const localPointer = documentToLocal(currPointerDoc.x, currPointerDoc.y, initCenter, rotRad);
                const ratio = sig.aspectRatio || ((initW > 0 && initH > 0) ? (initW / initH) : 2.5);
                // Small text boxes and check marks are legitimately smaller than a signature would ever be
                const small = sig.type === "text" || sig.type === "ink" || sig.type === "redact";
                // Redaction boxes are plain rectangles: corners resize width and height independently.
                const free = sig.type === "redact";
                const minW = small ? 6 : 20;
                const minH = small ? 4 : 10;

                const L = -initW / 2;
                const R = initW / 2;
                const T = -initH / 2;
                const B = initH / 2;

                let newL = L, newR = R, newT = T, newB = B;

                if (resizeHandle === "se") {
                    newR = localPointer.x;
                    newB = localPointer.y;
                    let newW = Math.max(minW, newR - L);
                    let newH = free ? Math.max(minH, newB - T) : Math.max(minH, Math.round(newW / ratio));
                    newR = L + newW;
                    newB = T + newH;
                } else if (resizeHandle === "nw") {
                    newL = localPointer.x;
                    newT = localPointer.y;
                    let newW = Math.max(minW, R - newL);
                    let newH = free ? Math.max(minH, B - newT) : Math.max(minH, Math.round(newW / ratio));
                    newL = R - newW;
                    newT = B - newH;
                } else if (resizeHandle === "ne") {
                    newR = localPointer.x;
                    newT = localPointer.y;
                    let newW = Math.max(minW, newR - L);
                    let newH = free ? Math.max(minH, B - newT) : Math.max(minH, Math.round(newW / ratio));
                    newR = L + newW;
                    newT = B - newH;
                } else if (resizeHandle === "sw") {
                    newL = localPointer.x;
                    newB = localPointer.y;
                    let newW = Math.max(minW, R - newL);
                    let newH = free ? Math.max(minH, newB - T) : Math.max(minH, Math.round(newW / ratio));
                    newL = R - newW;
                    if (free) {
                        newT = T;           // free box: the top stays put, the bottom follows the pointer
                        newB = T + newH;
                    } else {
                        newT = B - newH;
                    }
                } else if (resizeHandle === "n") {
                    newT = Math.min(B - 10, localPointer.y);
                } else if (resizeHandle === "s") {
                    newB = Math.max(T + 10, localPointer.y);
                } else if (resizeHandle === "w") {
                    newL = Math.min(R - 20, localPointer.x);
                } else if (resizeHandle === "e") {
                    newR = Math.max(L + 20, localPointer.x);
                }

                const finalW = Math.round(newR - newL);
                const finalH = Math.round(newB - newT);
                const localCenterNew = { x: (newL + newR) / 2, y: (newT + newB) / 2 };

                const docCenterNew = localToDocument(localCenterNew.x, localCenterNew.y, initCenter, rotRad);
                const finalX = Math.round(docCenterNew.x - finalW / 2);
                const finalY = Math.round(docCenterNew.y - finalH / 2);

                overlay.style.left = `${finalX * scale}px`;
                overlay.style.top = `${finalY * scale}px`;
                overlay.style.width = `${finalW * scale}px`;
                overlay.style.height = `${finalH * scale}px`;

                sig.x = finalX;
                sig.y = finalY;
                sig.width = finalW;
                sig.height = finalH;

                if (sig.type === "text" && initW > 0) {
                    // The SVG scales with the box for a live preview; the font size is committed on mouseup
                    sig.fontSize = initFontSize * finalW / initW;
                }

                if (sigXInput) sigXInput.value = finalX;
                if (sigYInput) sigYInput.value = finalY;
                if (sigWInput) sigWInput.value = finalW;
                if (sigHInput) sigHInput.value = finalH;
            }
        };

        const onMouseUp = (e) => {
            if (e.pointerId !== activePointerId) return;
            if (isRotating || isDragging || isResizing) {
                if (sig.type === "text" && isResizing) {
                    // Snap to a clean font size and re-fit the box to the text
                    const fontSize = normalizeFontSize(sig.fontSize);
                    store.updateSignatureOnDoc(sig.id, {
                        x: sig.x,
                        y: sig.y,
                        rotation: sig.rotation || 0,
                        fontSize,
                        ...measureTextBox({ ...sig, fontSize })
                    }, true);
                } else {
                    store.updateSignatureOnDoc(sig.id, {
                        x: sig.x,
                        y: sig.y,
                        width: sig.width,
                        height: sig.height,
                        rotation: sig.rotation || 0
                    }, true);
                }
                if (liveTooltip) liveTooltip.classList.add("hidden");
            }
            isDragging = false;
            isResizing = false;
            isRotating = false;
            resizeHandle = null;
            activePointerId = null;
            // Listeners are attached only once a gesture starts on this overlay (see pointerdown),
            // so an unrelated pointerup elsewhere can't detach them mid-drag.
            window.removeEventListener("pointermove", onMouseMove);
            window.removeEventListener("pointerup", onMouseUp);
            window.removeEventListener("pointercancel", onMouseUp);
        };
    }

    // --- Inspector Inputs & Handlers ---
    const sigOpacitySlider = document.getElementById("sigOpacitySlider");
    const sigOpacityValue = document.getElementById("sigOpacityValue");
    const sigZUpBtn = document.getElementById("sigZUpBtn");
    const sigZDownBtn = document.getElementById("sigZDownBtn");

    function syncInspectorInputs(sig) {
        if (!sig) return;
        if (sigXInput) sigXInput.value = Math.round(sig.x);
        if (sigYInput) sigYInput.value = Math.round(sig.y);
        if (sigWInput) sigWInput.value = Math.round(sig.width);
        if (sigHInput) sigHInput.value = Math.round(sig.height);
        syncRotationInputs(sig.rotation || 0);
        if (sigOpacitySlider) sigOpacitySlider.value = Math.round((sig.opacity !== undefined ? sig.opacity : 1.0) * 100);
        if (sigOpacityValue) sigOpacityValue.textContent = `${Math.round((sig.opacity !== undefined ? sig.opacity : 1.0) * 100)}%`;
        syncTextEditor();
        syncInkPanel();
    }

    function syncRotationInputs(deg) {
        deg = Math.round(deg || 0);
        if (sigRotSlider) sigRotSlider.value = deg;
        if (sigRotValue) sigRotValue.textContent = `${deg}°`;
    }

    if (sigRotSlider) {
        sigRotSlider.addEventListener("input", () => {
            const val = parseInt(sigRotSlider.value) || 0;
            if (sigRotValue) sigRotValue.textContent = `${val}°`;
            if (selectedSigId) {
                store.updateSignatureOnDoc(selectedSigId, { rotation: val });
                const ov = pdfCanvasContainer.querySelector(`.signature-overlay[data-sig-id="${selectedSigId}"]`);
                if (ov) ov.style.transform = `rotate(${val}deg)`;
            }
        });
    }

    if (sigRotResetBtn) {
        sigRotResetBtn.addEventListener("click", () => {
            if (selectedSigId) {
                store.updateSignatureOnDoc(selectedSigId, { rotation: 0 }, true);
                syncRotationInputs(0);
                const ov = pdfCanvasContainer.querySelector(`.signature-overlay[data-sig-id="${selectedSigId}"]`);
                if (ov) ov.style.transform = "rotate(0deg)";
            }
        });
    }

    if (sigRot90Btn) {
        sigRot90Btn.addEventListener("click", () => {
            if (selectedSigId) {
                const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === selectedSigId);
                let nextRot = ((sig && sig.rotation ? sig.rotation : 0) + 90) % 360;
                if (nextRot > 180) nextRot -= 360;
                store.updateSignatureOnDoc(selectedSigId, { rotation: nextRot }, true);
                syncRotationInputs(nextRot);
                const ov = pdfCanvasContainer.querySelector(`.signature-overlay[data-sig-id="${selectedSigId}"]`);
                if (ov) ov.style.transform = `rotate(${nextRot}deg)`;
            }
        });
    }

    if (sigOpacitySlider) {
        sigOpacitySlider.addEventListener("input", () => {
            const opacityVal = (parseInt(sigOpacitySlider.value) || 100) / 100;
            if (sigOpacityValue) sigOpacityValue.textContent = `${Math.round(opacityVal * 100)}%`;
            if (selectedSigId) {
                store.updateSignatureOnDoc(selectedSigId, { opacity: opacityVal });
                const ov = pdfCanvasContainer.querySelector(`.signature-overlay[data-sig-id="${selectedSigId}"]`);
                if (ov) ov.style.opacity = opacityVal;
            }
        });
    }

    if (sigZUpBtn) {
        sigZUpBtn.addEventListener("click", () => {
            if (selectedSigId) {
                const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === selectedSigId);
                if (sig) {
                    store.updateSignatureOnDoc(selectedSigId, { zIndex: (sig.zIndex || 1) + 1 }, true);
                }
            }
        });
    }

    if (sigZDownBtn) {
        sigZDownBtn.addEventListener("click", () => {
            if (selectedSigId) {
                const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === selectedSigId);
                if (sig) {
                    store.updateSignatureOnDoc(selectedSigId, { zIndex: Math.max(1, (sig.zIndex || 1) - 1) }, true);
                }
            }
        });
    }

    sigWInput.addEventListener("change", () => {
        if (selectedSigId) {
            const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === selectedSigId);
            if (sig && sig.type === "text") {
                scaleTextItem(sig, (parseFloat(sigWInput.value) || sig.width) / sig.width);
                return;
            }
            if (sig && sig.type === "redact") {
                store.updateSignatureOnDoc(selectedSigId, { width: Math.max(2, parseFloat(sigWInput.value) || sig.width) }, true);
                return;
            }
            const ratio = (sig && sig.aspectRatio) || (sig && sig.width && sig.height ? sig.width / sig.height : 2.5);
            const isInk = sig && sig.type === "ink";
            const newW = Math.max(isInk ? 4 : 20, parseFloat(sigWInput.value) || 150);
            const newH = Math.max(isInk ? 4 : 10, Math.round(newW / ratio));
            sigHInput.value = newH;
            store.updateSignatureOnDoc(selectedSigId, {
                width: newW,
                height: newH
            }, true);
        }
    });

    sigHInput.addEventListener("change", () => {
        if (selectedSigId) {
            const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === selectedSigId);
            if (sig && sig.type === "text") {
                scaleTextItem(sig, (parseFloat(sigHInput.value) || sig.height) / sig.height);
                return;
            }
            if (sig && sig.type === "redact") {
                store.updateSignatureOnDoc(selectedSigId, { height: Math.max(2, parseFloat(sigHInput.value) || sig.height) }, true);
                return;
            }
            const ratio = (sig && sig.aspectRatio) || (sig && sig.width && sig.height ? sig.width / sig.height : 2.5);
            const isInk = sig && sig.type === "ink";
            const newH = Math.max(isInk ? 4 : 10, parseFloat(sigHInput.value) || 60);
            const newW = Math.max(isInk ? 4 : 20, Math.round(newH * ratio));
            sigWInput.value = newW;
            store.updateSignatureOnDoc(selectedSigId, {
                width: newW,
                height: newH
            }, true);
        }
    });

    sigXInput.addEventListener("change", () => {
        if (selectedSigId) {
            store.updateSignatureOnDoc(selectedSigId, {
                x: parseFloat(sigXInput.value) || 50
            }, true);
        }
    });

    sigYInput.addEventListener("change", () => {
        if (selectedSigId) {
            store.updateSignatureOnDoc(selectedSigId, {
                y: parseFloat(sigYInput.value) || 50
            }, true);
        }
    });

    undoBtn.addEventListener("click", () => store.undoPlacement());
    redoBtn.addEventListener("click", () => store.redoPlacement());

    // The buttons start disabled in the HTML and nothing was ever re-enabling them, so Undo/Redo
    // were unreachable from the UI even though the underlying history stack worked correctly.
    store.subscribe("placement:updated", ({ canUndo, canRedo }) => {
        undoBtn.disabled = !canUndo;
        redoBtn.disabled = !canRedo;
    });

    // Keyboard shortcuts to match what the buttons' titles already advertise (⌘Z / ⌘⇧Z on Mac,
    // Ctrl+Z / Ctrl+Shift+Z elsewhere), which previously didn't exist.
    window.addEventListener("keydown", (e) => {
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
        if (sigStudioModal && !sigStudioModal.classList.contains("hidden")) return;
        if (["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
        e.preventDefault();
        if (e.shiftKey) {
            if (!redoBtn.disabled) store.redoPlacement();
        } else if (!undoBtn.disabled) {
            store.undoPlacement();
        }
    });

    // Steppers
    stepperMinusBtn.addEventListener("click", () => {
        const val = parseInt(dupCountInput.value) || 2;
        if (val > 1) dupCountInput.value = val - 1;
    });
    stepperPlusBtn.addEventListener("click", () => {
        const val = parseInt(dupCountInput.value) || 1;
        dupCountInput.value = val + 1;
    });

    signPagesMode.addEventListener("change", () => {
        if (signPagesMode.value === "custom") {
            customPageRangeGroup.classList.remove("hidden");
        } else {
            customPageRangeGroup.classList.add("hidden");
        }
        renderStageSignatures();
    });

    // --- Signature Studio Modal ---
    if (openSigStudioBtn) {
        openSigStudioBtn.addEventListener("click", () => {
            if (sigStudioModal) sigStudioModal.classList.remove("hidden");
            initCanvas();
        });
    }

    if (closeSigStudioBtn) closeSigStudioBtn.addEventListener("click", () => closeSigStudio());
    if (cancelSigModalBtn) cancelSigModalBtn.addEventListener("click", () => closeSigStudio());
    // Clicking the dimmed backdrop (not the dialog) closes it too.
    if (sigStudioModal) sigStudioModal.addEventListener("mousedown", (e) => {
        if (e.target === sigStudioModal) closeSigStudio();
    });


    modalTabs.forEach(tab => {
        tab.addEventListener("click", () => {
            modalTabs.forEach(t => t.classList.remove("active"));
            tab.classList.add("active");
            showSigHint(null);
            if (addAndKeepSigBtn) addAndKeepSigBtn.classList.toggle("hidden", tab.dataset.tab === "library");
            tabDraw.classList.add("hidden");
            tabUpload.classList.add("hidden");
            tabLibrary.classList.add("hidden");
            if (tabExtract) tabExtract.classList.add("hidden");

            if (tab.dataset.tab === "draw") {
                tabDraw.classList.remove("hidden");
            } else if (tab.dataset.tab === "upload") {
                tabUpload.classList.remove("hidden");
            } else if (tab.dataset.tab === "extract" && tabExtract) {
                tabExtract.classList.remove("hidden");
                // The shared "active signature" may still hold an upload from the other tab.
                if (extractState.dataUrl) store.setActiveSignature(extractState.dataUrl);
            } else if (tab.dataset.tab === "library") {
                tabLibrary.classList.remove("hidden");
                renderSavedLibrary(store.state.signature.savedSignatures);
            }
        });
    });

    const addSelectedLibSigsBtn = document.getElementById("addSelectedLibSigsBtn");
    const addAndKeepSigBtn = document.getElementById("addAndKeepSigBtn");
    let selectedLibSigIds = new Set();

    function renderSavedLibrary(savedList) {
        if (!sigLibraryGrid) return;
        selectedLibSigIds.clear();
        updateAddSelectedLibBtn();

        if (!savedList || savedList.length === 0) {
            sigLibraryGrid.innerHTML = `<p class="empty-library-text">No saved signatures yet. Draw or upload a signature to save it to your library!</p>`;
            return;
        }

        sigLibraryGrid.innerHTML = "";
        savedList.forEach(item => {
            const card = document.createElement("div");
            card.className = "sig-library-card";
            card.dataset.id = item.id;
            card.innerHTML = `
                <input type="checkbox" class="sig-card-checkbox">
                <div class="sig-lib-img">
                    <img src="${item.dataUrl}" alt="${item.title}">
                </div>
                <div class="sig-lib-info">
                    <span class="sig-lib-title">${item.title}</span>
                    <span class="sig-lib-date">${new Date(item.createdAt).toLocaleDateString()}</span>
                </div>
            `;

            const checkbox = card.querySelector(".sig-card-checkbox");

            card.addEventListener("click", (e) => {
                if (e.target !== checkbox) {
                    checkbox.checked = !checkbox.checked;
                }
                if (checkbox.checked) {
                    selectedLibSigIds.add(item.id);
                    card.classList.add("selected-card");
                } else {
                    selectedLibSigIds.delete(item.id);
                    card.classList.remove("selected-card");
                }
                updateAddSelectedLibBtn();
            });

            sigLibraryGrid.appendChild(card);
        });
    }

    function updateAddSelectedLibBtn() {
        if (!addSelectedLibSigsBtn) return;
        const count = selectedLibSigIds.size;
        addSelectedLibSigsBtn.textContent = count ? `Add ${count} to page` : "Add to page";
        addSelectedLibSigsBtn.disabled = count === 0;
    }

    if (addSelectedLibSigsBtn) {
        addSelectedLibSigsBtn.addEventListener("click", () => {
            const savedList = store.state.signature.savedSignatures;
            selectedLibSigIds.forEach(id => {
                const item = savedList.find(s => s.id === id);
                if (item) {
                    store.addSignatureToDoc(item.dataUrl);
                }
            });
            sigStudioModal.classList.add("hidden");
        });
    }

    function trimCanvas(canvas) {
        if (!canvas) return null;
        const ctx = canvas.getContext("2d");
        const w = canvas.width;
        const h = canvas.height;
        const imgData = ctx.getImageData(0, 0, w, h);
        const data = imgData.data;

        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const alpha = data[(y * w + x) * 4 + 3];
                if (alpha > 10) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        if (maxX === -1) return null;

        const pad = 8;
        minX = Math.max(0, minX - pad);
        minY = Math.max(0, minY - pad);
        maxX = Math.min(w, maxX + pad);
        maxY = Math.min(h, maxY + pad);

        const cropW = maxX - minX;
        const cropH = maxY - minY;

        const trimmedCanvas = document.createElement("canvas");
        trimmedCanvas.width = cropW;
        trimmedCanvas.height = cropH;
        const trimmedCtx = trimmedCanvas.getContext("2d");
        trimmedCtx.drawImage(canvas, minX, minY, cropW, cropH, 0, 0, cropW, cropH);

        return trimmedCanvas.toDataURL("image/png");
    }

    function trimImagePadding(img) {
        try {
            if (!img || !img.naturalWidth || !img.naturalHeight) return img ? img.src : null;
            const tempCanvas = document.createElement("canvas");
            tempCanvas.width = img.naturalWidth;
            tempCanvas.height = img.naturalHeight;
            const ctx = tempCanvas.getContext("2d");
            ctx.drawImage(img, 0, 0);
            const trimmed = trimCanvas(tempCanvas);
            return trimmed || img.src;
        } catch (e) {
            return img.src;
        }
    }

    // --- Signature Studio helpers ---
    const sigCanvasWrapper = document.getElementById("sigCanvasWrapper");
    const undoStrokeBtn = document.getElementById("undoStrokeBtn");
    const sigModalHint = document.getElementById("sigModalHint");
    const MAX_STROKE_UNDO = 40;
    let strokeHistory = []; // canvas snapshots taken before each stroke

    function showSigHint(msg, type = "error") {
        if (!sigModalHint) return;
        sigModalHint.textContent = msg || "";
        sigModalHint.className = `modal-hint ${msg ? type : ""}`;
    }

    function setCanvasHasInk(hasInk) {
        if (sigCanvasWrapper) sigCanvasWrapper.classList.toggle("has-ink", hasInk);
        if (hasInk) showSigHint(null);
    }

    function pushStrokeSnapshot() {
        if (!canvasCtx) return;
        strokeHistory.push(canvasCtx.getImageData(0, 0, sigCanvas.width, sigCanvas.height));
        if (strokeHistory.length > MAX_STROKE_UNDO) strokeHistory.shift();
        if (undoStrokeBtn) undoStrokeBtn.disabled = false;
    }

    function undoStroke() {
        if (!canvasCtx || !strokeHistory.length) return;
        const snap = strokeHistory.pop();
        // A resize in initCanvas() changes the buffer size; a stale snapshot can't be restored.
        if (snap.width === sigCanvas.width && snap.height === sigCanvas.height) {
            canvasCtx.putImageData(snap, 0, 0);
        } else {
            canvasCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
            strokeHistory = [];
        }
        if (undoStrokeBtn) undoStrokeBtn.disabled = strokeHistory.length === 0;
        setCanvasHasInk(!!trimCanvas(sigCanvas));
    }

    function clearSigCanvas() {
        if (canvasCtx) canvasCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
        strokeHistory = [];
        if (undoStrokeBtn) undoStrokeBtn.disabled = true;
        setCanvasHasInk(false);
    }

    function closeSigStudio() {
        if (sigStudioModal) sigStudioModal.classList.add("hidden");
        showSigHint(null);
    }

    function isSigStudioOpen() {
        return !!sigStudioModal && !sigStudioModal.classList.contains("hidden");
    }

    // Inside the studio: Esc closes it, ⌘Z / Ctrl+Z undoes the last stroke on the Draw tab.
    window.addEventListener("keydown", (e) => {
        if (!isSigStudioOpen()) return;
        if (e.key === "Escape") {
            e.preventDefault();
            closeSigStudio();
        } else if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === "z" && !tabDraw.classList.contains("hidden")) {
            e.preventDefault();
            undoStroke();
        }
    });

    function initCanvas() {
        if (!canvasCtx) return;

        // The canvas element is sized in CSS (width: 100%, height: 220px), but its backing pixel
        // buffer defaults to the fixed 560x220 from its HTML attributes. On a HiDPI/Retina screen,
        // or whenever the modal renders wider than 560px, that buffer gets upscaled to fill the
        // element and the drawn signature comes out soft/pixelated. Resizing the buffer to match
        // the actual on-screen size * devicePixelRatio fixes that at the source, so what's captured
        // (and later embedded in the PDF) is as sharp as the screen it was drawn on.
        // Resizing the buffer clears it, so only do it when the size actually changed.
        const dpr = window.devicePixelRatio || 1;
        const rect = sigCanvas.getBoundingClientRect();
        const targetW = Math.max(1, Math.round((rect.width || sigCanvas.clientWidth || 560) * dpr));
        const targetH = Math.max(1, Math.round((rect.height || 220) * dpr));
        if (sigCanvas.width !== targetW || sigCanvas.height !== targetH) {
            sigCanvas.width = targetW;
            sigCanvas.height = targetH;
        }
        canvasScale = sigCanvas.width / (rect.width || sigCanvas.clientWidth || 560);

        canvasCtx.lineCap = "round";
        canvasCtx.lineJoin = "round";
        canvasCtx.strokeStyle = activeColor;
        canvasCtx.lineWidth = strokeWidth * canvasScale;
    }

    if (sigCanvas) {
        const getCanvasPos = (e) => {
            const rect = sigCanvas.getBoundingClientRect();
            const clientX = e.touches ? e.touches[0].clientX : e.clientX;
            const clientY = e.touches ? e.touches[0].clientY : e.clientY;
            return {
                x: (clientX - rect.left) * (sigCanvas.width / rect.width),
                y: (clientY - rect.top) * (sigCanvas.height / rect.height)
            };
        };

        const startDraw = (e) => {
            isDrawing = true;
            pushStrokeSnapshot();
            setCanvasHasInk(true);
            const pos = getCanvasPos(e);
            canvasCtx.beginPath();
            canvasCtx.moveTo(pos.x, pos.y);
            e.preventDefault();
        };

        const drawMove = (e) => {
            if (!isDrawing) return;
            const pos = getCanvasPos(e);
            canvasCtx.lineTo(pos.x, pos.y);
            canvasCtx.stroke();
            e.preventDefault();
        };

        const stopDraw = () => { isDrawing = false; };

        sigCanvas.addEventListener("mousedown", startDraw);
        sigCanvas.addEventListener("mousemove", drawMove);
        window.addEventListener("mouseup", stopDraw);

        sigCanvas.addEventListener("touchstart", startDraw);
        sigCanvas.addEventListener("touchmove", drawMove);
        window.addEventListener("touchend", stopDraw);
    }

    clearCanvasBtn.addEventListener("click", clearSigCanvas);
    if (undoStrokeBtn) undoStrokeBtn.addEventListener("click", undoStroke);

    colorBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            colorBtns.forEach(b => b.classList.remove("active"));
            btn.classList.add("active");
            activeColor = btn.dataset.color;
            if (canvasCtx) canvasCtx.strokeStyle = activeColor;
        });
    });

    strokeWidthInput.addEventListener("input", () => {
        strokeWidth = parseInt(strokeWidthInput.value);
        if (canvasCtx) canvasCtx.lineWidth = strokeWidth * canvasScale;
    });

    sigUploadDropzone.addEventListener("click", () => sigImageFileInput.click());
    sigImageFileInput.addEventListener("change", (e) => {
        if (e.target.files && e.target.files[0]) {
            const reader = new FileReader();
            reader.onload = (evt) => {
                const img = new Image();
                img.onload = () => {
                    const trimmedDataUrl = trimImagePadding(img);
                    uploadedSigImg.src = trimmedDataUrl;
                    uploadedSigPreview.classList.remove("hidden");
                    store.setActiveSignature(trimmedDataUrl);
                };
                img.src = evt.target.result;
            };
            reader.readAsDataURL(e.target.files[0]);
        }
    });

    // --- AI extract: Claude locates the signature in a photo/scan/PDF; the server cuts it out ---
    const tabExtract = document.getElementById("tabExtract");
    const extractFileInput = document.getElementById("extractFileInput");
    const extractDropzone = document.getElementById("extractDropzone");
    const extractControls = document.getElementById("extractControls");
    const extractPreview = document.getElementById("extractPreview");
    const extractImg = document.getElementById("extractImg");
    const extractSensitivity = document.getElementById("extractSensitivity");
    const extractPageField = document.getElementById("extractPageField");
    const extractPage = document.getElementById("extractPage");
    const extractRetryBtn = document.getElementById("extractRetryBtn");
    const extractCropBtn = document.getElementById("extractCropBtn");
    const extractCropView = document.getElementById("extractCropView");
    const extractCropStage = document.getElementById("extractCropStage");
    const extractCropImg = document.getElementById("extractCropImg");
    const extractCropBox = document.getElementById("extractCropBox");
    const extractCropApplyBtn = document.getElementById("extractCropApplyBtn");
    const extractCropCancelBtn = document.getElementById("extractCropCancelBtn");
    // Whether the server has a Claude key. Without one, picking a file goes straight to cropping.
    const extractAiOn = !!tabExtract && tabExtract.dataset.ai === "1";
    // file: the chosen File; box: [l,t,r,b] fractions -- where Claude found the signature or the
    // crop the user drew (reused when only the sensitivity changes, so tuning doesn't cost another
    // API call); exactBox: box is a user crop (used as-is, not padded); dataUrl: current result;
    // preview: {page, url} of the upright image the crop is drawn on; cropDraft: box being drawn.
    const extractState = { file: null, box: null, exactBox: false, dataUrl: null, busy: false, seq: 0,
                           preview: null, cropDraft: null };

    async function runExtract({ reuseBox }) {
        if (!extractState.file) return;
        const seq = ++extractState.seq;
        extractState.busy = true;
        extractPreview.classList.add("busy");
        const askingClaude = !reuseBox && extractAiOn;
        showSigHint(askingClaude ? "Claude is looking for the signature…" : "Removing the background…", "info");

        const form = new FormData();
        form.append("file", extractState.file);
        form.append("sensitivity", extractSensitivity.value);
        form.append("page", extractPage.value || "1");
        if (reuseBox && extractState.box) {
            form.append("box", JSON.stringify(extractState.box));
            if (extractState.exactBox) form.append("exact_box", "1");
        }
        try {
            const res = await fetch("/api/extract-signature", { method: "POST", body: form });
            const data = await res.json().catch(() => ({}));
            if (seq !== extractState.seq) return; // a newer request superseded this one
            if (!res.ok || !data.success) throw new Error(data.error || `Extraction failed (${res.status}).`);
            if (data.ai_used) extractState.exactBox = false;
            extractState.box = data.box;
            extractState.dataUrl = data.data_url;
            extractImg.src = data.data_url;
            extractControls.classList.remove("hidden");
            extractDropzone.classList.add("hidden");
            store.setActiveSignature(data.data_url);
            if (data.ai_used) showSigHint("Signature found. Use Crop to adjust the area, or the sensitivity if strokes are missing.", "info");
            else showSigHint(extractState.box ? null : data.note, "info");
        } catch (err) {
            if (seq !== extractState.seq) return;
            showSigHint(err.message || "Extraction failed.");
        } finally {
            if (seq === extractState.seq) {
                extractState.busy = false;
                extractPreview.classList.remove("busy");
            }
        }
    }

    if (tabExtract) {
        const openPicker = () => extractFileInput.click();
        extractDropzone.addEventListener("click", openPicker);
        extractDropzone.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPicker(); }
        });
        extractDropzone.addEventListener("dragover", (e) => e.preventDefault());
        extractDropzone.addEventListener("drop", (e) => {
            e.preventDefault();
            const f = e.dataTransfer && e.dataTransfer.files[0];
            if (f) startExtract(f);
        });
        extractFileInput.addEventListener("change", (e) => {
            const f = e.target.files && e.target.files[0];
            if (f) startExtract(f);
            extractFileInput.value = ""; // allow re-picking the same file
        });
        extractRetryBtn.addEventListener("click", openPicker);
        extractCropBtn.addEventListener("click", openCrop);
        extractCropCancelBtn.addEventListener("click", () => {
            closeCrop();
            // Nothing extracted yet (no-key flow): back to choosing a file.
            if (!extractState.dataUrl) resetExtract();
        });
        extractCropApplyBtn.addEventListener("click", () => {
            if (!extractState.cropDraft) return;
            extractState.box = extractState.cropDraft;
            extractState.exactBox = true;
            closeCrop();
            runExtract({ reuseBox: true });
        });
        initCropDrawing();

        let sensTimer = null;
        extractSensitivity.addEventListener("input", () => {
            clearTimeout(sensTimer);
            if (isCropOpen()) return; // applied together with the crop
            sensTimer = setTimeout(() => runExtract({ reuseBox: true }), 250);
        });
        // A different PDF page: the old box and preview no longer apply.
        extractPage.addEventListener("change", () => {
            extractState.box = null;
            extractState.exactBox = false;
            if (extractAiOn) { closeCrop(); runExtract({ reuseBox: false }); }
            else openCrop();
        });
    }

    function resetExtract() {
        Object.assign(extractState, { file: null, box: null, exactBox: false, dataUrl: null, preview: null, cropDraft: null });
        extractState.seq++; // drop any in-flight result
        extractImg.src = "";
        extractControls.classList.add("hidden");
        extractDropzone.classList.remove("hidden");
        showSigHint(null);
    }

    function startExtract(file) {
        const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
        Object.assign(extractState, { file, box: null, exactBox: false, dataUrl: null, preview: null, cropDraft: null });
        extractPage.value = "1";
        extractPageField.classList.toggle("hidden", !isPdf);
        extractImg.src = "";
        extractControls.classList.remove("hidden");
        extractDropzone.classList.add("hidden");
        closeCrop();
        if (extractAiOn) runExtract({ reuseBox: false });
        else openCrop();
    }

    // --- Crop: drag a box over the upright image; coordinates are 0..1 fractions of it ---
    const isCropOpen = () => !extractCropView.classList.contains("hidden");

    function closeCrop() {
        extractCropView.classList.add("hidden");
        extractPreview.classList.remove("hidden");
        extractCropBtn.classList.remove("hidden");
    }

    function drawCropBox(box) {
        if (!box) { extractCropBox.classList.add("hidden"); return; }
        const [l, t, r, b] = box;
        Object.assign(extractCropBox.style, {
            left: `${l * 100}%`, top: `${t * 100}%`, width: `${(r - l) * 100}%`, height: `${(b - t) * 100}%`,
        });
        extractCropBox.classList.remove("hidden");
    }

    async function openCrop() {
        if (!extractState.file) return;
        extractCropView.classList.remove("hidden");
        extractPreview.classList.add("hidden");
        extractCropBtn.classList.add("hidden");
        extractState.cropDraft = extractState.box;
        drawCropBox(extractState.cropDraft);
        extractCropApplyBtn.disabled = !extractState.cropDraft;

        const page = extractPage.value || "1";
        if (extractState.preview && extractState.preview.page === page) {
            extractCropImg.src = extractState.preview.url;
            return;
        }
        // The server sends the image upright (phone EXIF rotation applied, PDF page rendered), so
        // the box drawn here lines up with what the cut-out uses.
        extractCropImg.src = "";
        showSigHint("Loading the image…", "info");
        const form = new FormData();
        form.append("file", extractState.file);
        form.append("page", page);
        form.append("preview", "1");
        const file = extractState.file;
        try {
            const res = await fetch("/api/extract-signature", { method: "POST", body: form });
            const data = await res.json().catch(() => ({}));
            if (file !== extractState.file) return; // a different file was picked meanwhile
            if (!res.ok || !data.success) throw new Error(data.error || `Couldn't open the image (${res.status}).`);
            extractState.preview = { page, url: data.image };
            extractCropImg.src = data.image;
            showSigHint(null);
        } catch (err) {
            showSigHint(err.message || "Couldn't open the image.");
        }
    }

    function initCropDrawing() {
        let start = null;
        const toFrac = (e) => {
            const rect = extractCropStage.getBoundingClientRect();
            const clamp = (v) => Math.min(1, Math.max(0, v));
            return [clamp((e.clientX - rect.left) / rect.width), clamp((e.clientY - rect.top) / rect.height)];
        };
        const boxFrom = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];

        extractCropStage.addEventListener("pointerdown", (e) => {
            if (!extractCropImg.src) return;
            start = toFrac(e);
            extractCropStage.setPointerCapture(e.pointerId);
            e.preventDefault();
        });
        extractCropStage.addEventListener("pointermove", (e) => {
            if (!start) return;
            drawCropBox(boxFrom(start, toFrac(e)));
        });
        const finish = (e) => {
            if (!start) return;
            const box = boxFrom(start, toFrac(e));
            start = null;
            // A click (or a sliver) isn't a crop: keep the previous box.
            if (box[2] - box[0] < 0.02 || box[3] - box[1] < 0.02) {
                drawCropBox(extractState.cropDraft);
                return;
            }
            extractState.cropDraft = box;
            drawCropBox(box);
            extractCropApplyBtn.disabled = false;
        };
        extractCropStage.addEventListener("pointerup", finish);
        extractCropStage.addEventListener("pointercancel", () => { start = null; drawCropBox(extractState.cropDraft); });
    }

    if (addAndKeepSigBtn) {
        addAndKeepSigBtn.addEventListener("click", async () => {
            const activeTab = document.querySelector(".modal-tab.active").dataset.tab;
            let sigData = store.state.signature.activeDataUrl;

            if (activeTab === "extract") {
                if (!extractState.dataUrl || extractState.busy) {
                    showSigHint(extractState.busy ? "Still extracting…" : "Choose a photo or scan first.");
                    return;
                }
                await store.saveSignatureToLibrary(extractState.dataUrl, "Extracted Signature");
                showSigHint("Saved to your library.", "info");
                return;
            }

            if (activeTab === "draw" && canvasCtx) {
                // trimCanvas() returns null for a blank canvas -- don't fall back to capturing the
                // whole (blank) canvas anyway, or "draw nothing, click this" saves an invisible
                // signature to the library.
                sigData = trimCanvas(sigCanvas);
                if (!sigData) {
                    showSigHint("Draw your signature first.");
                    return;
                }
                await store.saveSignatureToLibrary(sigData, "Handwritten Signature");
                clearSigCanvas();
                showSigHint("Saved to your library. Draw the next one.", "info");
            } else if (activeTab === "upload" && sigData) {
                await store.saveSignatureToLibrary(sigData, "Uploaded Signature");
                showSigHint("Saved to your library.", "info");
            } else if (activeTab === "upload") {
                showSigHint("Choose an image first.");
            }
            // Draw/upload tabs only save to the library here — "Add & Draw Another" means stay open
            // and build up the library, not also drop an unrequested copy onto the document at a
            // default corner. Placing onto the page is what "Use This Signature" and the library
            // tray/tab's own placement actions are for.
        });
    }

    saveSigModalBtn.addEventListener("click", async () => {
        const activeTab = document.querySelector(".modal-tab.active").dataset.tab;
        let sigData = store.state.signature.activeDataUrl;

        if (activeTab === "draw" && canvasCtx) {
            // trimCanvas() returns null for a blank canvas -- don't fall back to capturing the
            // whole (blank) canvas anyway, or "click Use This Signature" with nothing drawn places
            // an invisible signature on the document.
            sigData = trimCanvas(sigCanvas);
            if (!sigData) {
                showSigHint("Draw your signature first.");
                return;
            }
            await store.saveSignatureToLibrary(sigData, "Handwritten Signature");
        } else if (activeTab === "extract") {
            if (!extractState.dataUrl || extractState.busy) {
                showSigHint(extractState.busy ? "Still extracting…" : "Choose a photo or scan first.");
                return;
            }
            sigData = extractState.dataUrl;
            await store.saveSignatureToLibrary(sigData, "Extracted Signature");
        } else if (activeTab === "upload" && sigData) {
            await store.saveSignatureToLibrary(sigData, "Uploaded Signature");
        } else if (activeTab === "library" && selectedLibSigIds.size > 0) {
            const savedList = store.state.signature.savedSignatures;
            selectedLibSigIds.forEach(id => {
                const item = savedList.find(s => s.id === id);
                if (item) store.addSignatureToDoc(item.dataUrl);
            });
            sigStudioModal.classList.add("hidden");
            return;
        } else if (activeTab === "upload" && !sigData) {
            showSigHint("Choose an image first.");
            return;
        } else if (activeTab === "library") {
            showSigHint("Select at least one saved signature.");
            return;
        }

        if (sigData) {
            store.addSignatureToDoc(sigData);
        }

        sigStudioModal.classList.add("hidden");
    });


    // --- Overlay payload (signature images + text boxes) sent to /api/sign and /api/preview-pdf ---
    function buildOverlaysPayload(items) {
        const pagesModeVal = signPagesMode ? signPagesMode.value : "current";
        const pageSpecVal = (signPageSpecInput && signPageSpecInput.value) ? signPageSpecInput.value : "";
        const num = (v, fallback) => (v !== undefined && v !== null && Number.isFinite(Number(v))) ? Number(v) : fallback;

        return items.map(s => {
            const common = {
                pages_spec: pagesModeVal === "current" ? ((s.page != null) ? s.page.toString() : "1") : (pagesModeVal === "custom" ? pageSpecVal : ""),
                x: num(s.x, 50),
                y: num(s.y, 50),
                width: num(s.width, 150),
                height: num(s.height, 60),
                rotation: num(s.rotation, 0),
                scale_x: num(s.scaleX, 1.0),
                scale_y: num(s.scaleY, 1.0),
                opacity: num(s.opacity, 1.0),
                z_index: num(s.zIndex, 1) || 1,
                locked: !!s.locked,
                y_from_top: true
            };
            if (s.type === "text") {
                return {
                    ...common,
                    type: "text",
                    text: s.text || "",
                    font_family: s.fontFamily || "helvetica",
                    font_size: num(s.fontSize, 16),
                    bold: !!s.bold,
                    italic: !!s.italic,
                    color: s.color || "#000000"
                };
            }
            if (s.type === "redact") {
                return { ...common, type: "redact", rotation: 0, color: s.color || "#000000" };
            }
            if (s.type === "ink") {
                return {
                    ...common,
                    type: "ink",
                    strokes: s.strokes || [],
                    base_width: num(s.baseWidth, common.width),
                    base_height: num(s.baseHeight, common.height),
                    line_width: num(s.lineWidth, 1.5),
                    color: s.color || "#000000"
                };
            }
            return { ...common, signature_img: s.dataUrl || "" };
        });
    }

    // --- Text Boxes ---
    // Text is laid out on a fixed grid so the stage matches the exported PDF exactly:
    // each line is TEXT_LINE_HEIGHT * fontSize tall and the first baseline sits
    // TEXT_BASELINE * fontSize below the box top. Keep in sync with core.py.
    const TEXT_LINE_HEIGHT = 1.2;
    const TEXT_BASELINE = 0.9;
    const TEXT_MIN_FONT_SIZE = 4;
    const TEXT_MAX_FONT_SIZE = 400;
    // --- Text fonts ---
    // FONT_CATALOG comes from core.text_font_catalog(): the 3 built-in PDF fonts plus the families
    // bundled in static/fonts. Each bundled family gets an @font-face per cut it actually has, under
    // a private name, so the stage draws with exactly the files the PDF export embeds.
    const FONT_CATALOG = window.FONT_CATALOG || [];
    const FONT_BY_KEY = Object.fromEntries(FONT_CATALOG.map(f => [f.key, f]));
    const FALLBACK_STACK = { sans: "sans-serif", serif: "serif", script: "cursive" };
    const TEXT_FONT_STACKS = {
        helvetica: "Helvetica, Arial, sans-serif",
        times: "'Times New Roman', Times, serif",
        courier: "'Courier New', Courier, monospace"
    };
    (function registerEmbeddedFonts() {
        const rules = [];
        FONT_CATALOG.filter(f => f.files).forEach(f => {
            const face = `PDFS ${f.label}`;
            TEXT_FONT_STACKS[f.key] = `'${face}', ${FALLBACK_STACK[f.category] || "sans-serif"}`;
            Object.entries(f.files).forEach(([cut, file]) => {
                const [weight, style] = cut.split("-");
                rules.push(`@font-face { font-family: '${face}'; font-weight: ${weight === "bold" ? 700 : 400}; font-style: ${style}; font-display: block; src: url('/static/fonts/${file}.ttf') format('truetype'); }`);
            });
        });
        const styleEl = document.createElement("style");
        styleEl.textContent = rules.join("\n");
        document.head.appendChild(styleEl);
    })();

    // Bold/italic as they will actually be drawn: a family without that cut draws its regular one
    // (mirrors core._embedded_font), so the stage never shows a faux style the PDF can't match.
    function effectiveStyle(t) {
        const f = FONT_BY_KEY[t.fontFamily];
        return {
            bold: !!t.bold && (!f || f.bold),
            italic: !!t.italic && (!f || f.italic)
        };
    }

    function fontCss(t, size) {
        const eff = effectiveStyle(t);
        return `${eff.italic ? "italic " : ""}${eff.bold ? "bold " : ""}${size}px ${TEXT_FONT_STACKS[t.fontFamily] || TEXT_FONT_STACKS.helvetica}`;
    }

    // Resolves once the cut a text item needs is ready to measure (built-in fonts resolve at once).
    const fontLoads = new Map();
    function ensureFontLoaded(t) {
        const f = FONT_BY_KEY[t.fontFamily];
        if (!f || !f.files || !document.fonts || !document.fonts.load) return Promise.resolve();
        const key = fontCss(t, 16);
        if (!fontLoads.has(key)) fontLoads.set(key, document.fonts.load(key).catch(() => []));
        return fontLoads.get(key);
    }
    // Characters the PDF standard fonts can draw (Windows-1252)
    const CP1252_EXTRAS = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";

    const addTextBtn = document.getElementById("addTextBtn");
    const textEditor = document.getElementById("textEditor");
    const textEditorHint = document.getElementById("textEditorHint");
    const textContentInput = document.getElementById("textContentInput");
    const textCharWarning = document.getElementById("textCharWarning");
    const textFontSelect = document.getElementById("textFontSelect");
    const textSizeInput = document.getElementById("textSizeInput");
    const textBoldBtn = document.getElementById("textBoldBtn");
    const textItalicBtn = document.getElementById("textItalicBtn");
    const textColorInput = document.getElementById("textColorInput");
    const textColorBtns = document.querySelectorAll(".text-color-btn");
    const textColorSwatch = document.getElementById("textColorSwatch");
    const fontPickerBtn = document.getElementById("fontPickerBtn");
    const fontPickerLabel = document.getElementById("fontPickerLabel");

    function setColorSwatch(hex) {
        if (textColorSwatch) textColorSwatch.style.setProperty("--swatch", hex || "#000000");
    }

    const measureCtx = document.createElement("canvas").getContext("2d");
    // The PDF places glyphs by plain advance widths (no kerning pairs, no ligatures), so the stage
    // must too, or Montserrat text would come out ~1% wider in the export than it looks here.
    measureCtx.fontKerning = "none";
    // Style used for the next box added, so a run of labels can share a look
    let lastTextStyle = { fontFamily: "helvetica", fontSize: 16, bold: false, italic: false, color: "#000000" };

    function escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
    }

    function textItemLabel(sig) {
        const flat = (sig.text || "").replace(/\s+/g, " ").trim();
        if (!flat) return "Text (empty)";
        return `Text "${flat.length > 14 ? flat.slice(0, 14) + "…" : flat}"`;
    }

    function normalizeFontSize(size) {
        const rounded = Math.round((Number(size) || 16) * 2) / 2;
        return Math.max(TEXT_MIN_FONT_SIZE, Math.min(TEXT_MAX_FONT_SIZE, rounded));
    }

    // Would this text lose characters ("?") when drawn in the given font? Mirrors core.py.
    function hasUnsupportedChars(text, fontFamily) {
        const coverage = window.FONT_COVERAGE || {};
        const ranges = coverage[fontFamily] || null;
        for (const ch of text) {
            const c = ch.codePointAt(0);
            if (c === 10 || c === 13) continue;
            const ok = ranges
                ? ranges.some(([lo, hi]) => c >= lo && c <= hi)
                : ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || CP1252_EXTRAS.includes(ch));
            if (!ok) return true;
        }
        return false;
    }

    // Size of the box that hugs the text (in PDF points)
    function measureTextBox(t) {
        const fontSize = t.fontSize || 16;
        measureCtx.font = fontCss(t, fontSize);
        const lines = String(t.text || "").split("\n");
        const widest = Math.max(...lines.map(line => measureCtx.measureText(line).width));
        const width = Math.max(fontSize * 0.6, Math.round(widest * 100) / 100);
        const height = Math.round(lines.length * TEXT_LINE_HEIGHT * fontSize * 100) / 100;
        return { width, height, aspectRatio: width / height };
    }

    // The SVG viewBox is the box in PDF points, so the stage draws exactly what the PDF will contain
    function buildTextSvg(sig) {
        const fontSize = sig.fontSize || 16;
        const eff = effectiveStyle(sig);
        const lines = String(sig.text || "").split("\n");
        const rows = lines.map((line, i) =>
            `<text x="0" y="${(TEXT_BASELINE + i * TEXT_LINE_HEIGHT) * fontSize}" xml:space="preserve" style="white-space:pre">${escapeHtml(line)}</text>`
        ).join("");
        return `<svg class="text-overlay-svg" viewBox="0 0 ${sig.width} ${sig.height}" preserveAspectRatio="none"
                    font-family="${TEXT_FONT_STACKS[sig.fontFamily] || TEXT_FONT_STACKS.helvetica}"
                    font-size="${fontSize}" font-weight="${eff.bold ? "bold" : "normal"}"
                    font-style="${eff.italic ? "italic" : "normal"}" fill="${escapeHtml(sig.color || "#000000")}"
                    style="font-synthesis:none;font-kerning:none;font-variant-ligatures:none;font-feature-settings:'kern' 0,'liga' 0,'clig' 0">${rows}</svg>`;
    }

    function getSelectedTextItem() {
        const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === selectedSigId);
        return sig && sig.type === "text" ? sig : null;
    }

    // Applies a text/style change, re-fitting the box to the new text
    function applyTextChange(sig, changes, recordHistory = false) {
        const next = { ...sig, ...changes };
        if (changes.fontSize !== undefined) next.fontSize = normalizeFontSize(next.fontSize);
        store.updateSignatureOnDoc(sig.id, {
            ...changes,
            fontSize: next.fontSize,
            ...measureTextBox(next)
        }, recordHistory);
        syncInspectorInputs(sig);
        // Canvas measuring silently uses a fallback font until the real one has loaded; re-fit then.
        ensureFontLoaded(next).then(() => refitTextItems(next.fontFamily));
    }

    function refitTextItems(fontFamily) {
        store.state.signature.activeSignaturesOnDoc
            .filter(s => s.type === "text" && s.fontFamily === fontFamily)
            .forEach(s => {
                const box = measureTextBox(s);
                if (Math.abs(box.width - s.width) > 0.01 || Math.abs(box.height - s.height) > 0.01) {
                    store.updateSignatureOnDoc(s.id, box);
                }
            });
    }

    // Used by the W/H inspector inputs: resizing a text box scales its font
    function scaleTextItem(sig, factor) {
        if (!Number.isFinite(factor) || factor <= 0) return;
        applyTextChange(sig, { fontSize: sig.fontSize * factor }, true);
    }

    function focusTextEditor() {
        if (!textContentInput || !getSelectedTextItem()) return;
        textContentInput.focus();
        textContentInput.select();
    }

    function syncTextEditor() {
        if (!textEditor) return;
        const sig = getSelectedTextItem();
        textEditor.classList.toggle("hidden", !sig);
        if (textEditorHint) textEditorHint.classList.toggle("hidden", !!sig);
        if (!sig) return;

        // Don't fight the caret while the user is typing
        if (document.activeElement !== textContentInput) textContentInput.value = sig.text;
        if (document.activeElement !== textSizeInput) textSizeInput.value = sig.fontSize;
        textFontSelect.value = sig.fontFamily;
        const fontInfo = FONT_BY_KEY[sig.fontFamily];
        if (fontPickerLabel) {
            fontPickerLabel.textContent = fontInfo ? fontInfo.label : sig.fontFamily;
            fontPickerLabel.style.fontFamily = TEXT_FONT_STACKS[sig.fontFamily] || "";
        }
        [[textBoldBtn, "bold", "Bold"], [textItalicBtn, "italic", "Italic"]].forEach(([btn, prop, name]) => {
            const available = !fontInfo || fontInfo[prop];
            btn.disabled = !available;
            btn.title = available ? name : `${fontInfo.label} has no ${name.toLowerCase()} style`;
            btn.classList.toggle("active", available && !!sig[prop]);
        });
        textColorInput.value = sig.color;
        setColorSwatch(sig.color);
        textColorBtns.forEach(b => b.classList.toggle("active", b.dataset.color === sig.color));
        textCharWarning.classList.toggle("hidden", !hasUnsupportedChars(sig.text || "", sig.fontFamily));
    }

    function rememberTextStyle(sig) {
        lastTextStyle = { fontFamily: sig.fontFamily, fontSize: sig.fontSize, bold: sig.bold, italic: sig.italic, color: sig.color };
    }

    // New boxes use lastTextStyle; warm that font so the first box is measured with it.
    ensureFontLoaded(lastTextStyle);

    if (addTextBtn) {
        addTextBtn.addEventListener("click", () => {
            const doc = store.state.document;
            if (!doc.totalPages) {
                showStatus("Upload a PDF first, then add text to it.", "error");
                return;
            }
            showStatus(null);

            const props = { text: "Your text", ...lastTextStyle };
            const box = measureTextBox(props);
            const page = doc.pageDimensions[doc.currentPage - 1] || doc.pageDimensions[0];
            // Centered on the page, fanned out so consecutive boxes don't stack exactly
            const fan = (store.state.signature.activeSignaturesOnDoc.length % 6) * 18;
            const sig = store.addTextToDoc({
                ...props,
                ...box,
                page: doc.currentPage,
                x: Math.max(0, Math.round((page.width - box.width) / 2) + fan),
                y: Math.max(0, Math.round((page.height - box.height) / 2) + fan)
            });

            selectedSigId = sig.id;
            syncInspectorInputs(sig);
            renderStageSignatures();
            focusTextEditor();
            ensureFontLoaded(sig).then(() => refitTextItems(sig.fontFamily));
        });
    }

    if (textContentInput) {
        let editSnapshotTaken = false;
        textContentInput.addEventListener("focus", () => { editSnapshotTaken = false; });
        textContentInput.addEventListener("input", () => {
            const sig = getSelectedTextItem();
            if (!sig) return;
            // One undo step per editing session rather than one per keystroke
            if (!editSnapshotTaken) {
                store.recordStateSnapshot();
                editSnapshotTaken = true;
            }
            applyTextChange(sig, { text: textContentInput.value });
        });
    }

    textFontSelect.addEventListener("change", () => {
        const sig = getSelectedTextItem();
        if (!sig) return;
        applyTextChange(sig, { fontFamily: textFontSelect.value }, true);
        rememberTextStyle(sig);
    });

    textSizeInput.addEventListener("change", () => {
        const sig = getSelectedTextItem();
        if (!sig) return;
        applyTextChange(sig, { fontSize: parseFloat(textSizeInput.value) || sig.fontSize }, true);
        rememberTextStyle(sig);
    });

    [[textBoldBtn, "bold"], [textItalicBtn, "italic"]].forEach(([btn, prop]) => {
        btn.addEventListener("click", () => {
            const sig = getSelectedTextItem();
            if (!sig) return;
            applyTextChange(sig, { [prop]: !sig[prop] }, true);
            rememberTextStyle(sig);
        });
    });

    textColorBtns.forEach(btn => {
        btn.addEventListener("click", () => {
            const sig = getSelectedTextItem();
            if (!sig) return;
            applyTextChange(sig, { color: btn.dataset.color }, true);
            rememberTextStyle(sig);
        });
    });

    // The native picker fires "input" continuously while dragging: one undo step per pick
    let colorSnapshotTaken = false;
    textColorInput.addEventListener("input", () => {
        const sig = getSelectedTextItem();
        if (!sig) return;
        if (!colorSnapshotTaken) {
            store.recordStateSnapshot();
            colorSnapshotTaken = true;
        }
        applyTextChange(sig, { color: textColorInput.value });
        rememberTextStyle(sig);
    });
    textColorInput.addEventListener("change", () => { colorSnapshotTaken = false; });

    // --- Font picker (Figma-style list, each name drawn in its own font) ---
    const FONT_GROUPS = [["standard", "Standard"], ["sans", "Sans serif"], ["serif", "Serif"], ["script", "Script & handwriting"]];
    FONT_CATALOG.forEach(f => textFontSelect.add(new Option(f.label, f.key)));

    let fontPopover = null;
    let fontPreviewsLoaded = false;

    function closeFontPicker() {
        if (!fontPopover) return;
        fontPopover.remove();
        fontPopover = null;
        fontPickerBtn.setAttribute("aria-expanded", "false");
    }

    function openFontPicker() {
        closeFontPicker();
        const current = textFontSelect.value;
        const pop = document.createElement("div");
        pop.className = "font-popover";
        pop.innerHTML = `
            <input type="text" class="font-search" placeholder="Search fonts" aria-label="Search fonts" spellcheck="false">
            <div class="font-list" role="listbox"></div>`;
        const list = pop.querySelector(".font-list");
        const search = pop.querySelector(".font-search");

        FONT_GROUPS.forEach(([cat, title]) => {
            const fonts = FONT_CATALOG.filter(f => f.category === cat);
            if (!fonts.length) return;
            list.insertAdjacentHTML("beforeend", `<div class="font-group-title" data-group="${cat}">${title}</div>`);
            fonts.forEach(f => {
                const opt = document.createElement("button");
                opt.type = "button";
                opt.className = `font-option ${f.key === current ? "selected" : ""}`;
                opt.setAttribute("role", "option");
                opt.dataset.key = f.key;
                opt.dataset.group = cat;
                opt.innerHTML = `<span class="font-option-name" style="font-family:${TEXT_FONT_STACKS[f.key]}">${escapeHtml(f.label)}</span>
                    <svg class="font-option-check" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
                opt.addEventListener("click", () => chooseFont(f.key));
                list.appendChild(opt);
            });
        });

        search.addEventListener("input", () => {
            const q = search.value.trim().toLowerCase();
            list.querySelectorAll(".font-option").forEach(o => {
                o.classList.toggle("hidden", !!q && !FONT_BY_KEY[o.dataset.key].label.toLowerCase().includes(q));
            });
            list.querySelectorAll(".font-group-title").forEach(t => {
                t.classList.toggle("hidden", !list.querySelector(`.font-option[data-group="${t.dataset.group}"]:not(.hidden)`));
            });
            const first = list.querySelector(".font-option:not(.hidden)");
            list.querySelectorAll(".font-option.focused").forEach(o => o.classList.remove("focused"));
            if (first) first.classList.add("focused");
        });

        search.addEventListener("keydown", (e) => {
            const visible = Array.from(list.querySelectorAll(".font-option:not(.hidden)"));
            let idx = visible.findIndex(o => o.classList.contains("focused"));
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (idx === -1) idx = visible.findIndex(o => o.classList.contains("selected"));
                idx = Math.max(0, Math.min(visible.length - 1, idx + (e.key === "ArrowDown" ? 1 : -1)));
                visible.forEach(o => o.classList.remove("focused"));
                if (visible[idx]) { visible[idx].classList.add("focused"); visible[idx].scrollIntoView({ block: "nearest" }); }
            } else if (e.key === "Enter") {
                e.preventDefault();
                const pick = visible[idx] || visible[0];
                if (pick) chooseFont(pick.dataset.key);
            } else if (e.key === "Escape") {
                e.stopPropagation();
                closeFontPicker();
                fontPickerBtn.focus();
            }
        });

        document.body.appendChild(pop);
        const r = fontPickerBtn.getBoundingClientRect();
        const width = Math.max(220, r.width);
        pop.style.width = `${width}px`;
        pop.style.left = `${Math.min(r.left, window.innerWidth - width - 8)}px`;
        const below = window.innerHeight - r.bottom - 12;
        if (below >= 260) {
            pop.style.top = `${r.bottom + 4}px`;
            pop.style.maxHeight = `${Math.min(420, below)}px`;
        } else {
            pop.style.bottom = `${window.innerHeight - r.top + 4}px`;
            pop.style.maxHeight = `${Math.min(420, r.top - 12)}px`;
        }
        fontPopover = pop;
        fontPickerBtn.setAttribute("aria-expanded", "true");
        const sel = list.querySelector(".font-option.selected");
        if (sel) sel.scrollIntoView({ block: "center" });
        search.focus();

        // Load each family's regular cut so the list can preview it (only the first time).
        if (!fontPreviewsLoaded) {
            fontPreviewsLoaded = true;
            FONT_CATALOG.filter(f => f.files).forEach(f => ensureFontLoaded({ fontFamily: f.key }));
        }
    }

    function chooseFont(key) {
        closeFontPicker();
        if (textFontSelect.value !== key) {
            textFontSelect.value = key;
            textFontSelect.dispatchEvent(new Event("change"));
        }
        fontPickerBtn.focus();
    }

    if (fontPickerBtn) {
        fontPickerBtn.addEventListener("click", () => fontPopover ? closeFontPicker() : openFontPicker());
        window.addEventListener("mousedown", (e) => {
            if (fontPopover && !fontPopover.contains(e.target) && !fontPickerBtn.contains(e.target)) closeFontPicker();
        });
        window.addEventListener("resize", closeFontPicker);
    }

    // --- Color picker (replaces the OS picker: saturation/value square, hue, hex, eyedropper) ---
    const colorMath = {
        hexToRgb(hex) {
            let h = String(hex || "").trim().replace(/^#/, "");
            if (/^[0-9a-f]{3}$/i.test(h)) h = h.split("").map(c => c + c).join("");
            if (!/^[0-9a-f]{6}$/i.test(h)) return null;
            const n = parseInt(h, 16);
            return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
        },
        rgbToHex({ r, g, b }) {
            return "#" + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
        },
        rgbToHsv({ r, g, b }) {
            r /= 255; g /= 255; b /= 255;
            const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
            let h = 0;
            if (d) {
                if (max === r) h = ((g - b) / d) % 6;
                else if (max === g) h = (b - r) / d + 2;
                else h = (r - g) / d + 4;
                h = (h * 60 + 360) % 360;
            }
            return { h, s: max ? d / max : 0, v: max };
        },
        hsvToRgb({ h, s, v }) {
            const f = (n) => {
                const k = (n + h / 60) % 6;
                return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
            };
            return { r: f(5) * 255, g: f(3) * 255, b: f(1) * 255 };
        }
    };

    const COLOR_PRESETS = ["#000000", "#434343", "#999999", "#ffffff", "#003366", "#0066cc", "#0d99ff", "#14ae5c",
                           "#cc0000", "#f24822", "#ffa629", "#9747ff"];
    let colorPopover = null;
    let colorPopoverTarget = null;

    // What a color picker edits: the text color by default; the eraser passes its own target.
    const textColorTarget = {
        label: "Text color",
        get anchor() { return textColorSwatch; },
        value: () => textColorInput.value,
        apply: (hex, type) => {
            textColorInput.value = hex;
            setColorSwatch(hex);
            textColorInput.dispatchEvent(new Event(type));
        }
    };

    function closeColorPicker() {
        if (!colorPopover) return;
        colorPopover.remove();
        colorPopover = null;
        if (colorPopoverTarget && colorPopoverTarget.anchor) colorPopoverTarget.anchor.setAttribute("aria-expanded", "false");
        colorPopoverTarget = null;
    }

    function openColorPicker(target = textColorTarget) {
        closeColorPicker();
        let hsv = colorMath.rgbToHsv(colorMath.hexToRgb(target.value()) || { r: 0, g: 0, b: 0 });

        const pop = document.createElement("div");
        pop.className = "color-popover";
        pop.setAttribute("role", "dialog");
        pop.setAttribute("aria-label", target.label);
        pop.innerHTML = `
            <div class="cp-sv" tabindex="0" aria-label="Saturation and brightness"><div class="cp-sv-thumb"></div></div>
            <div class="cp-row">
                ${"EyeDropper" in window ? `<button type="button" class="cp-eyedrop icon-btn" title="Pick a color from the screen">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3z"/></svg>
                </button>` : ""}
                <div class="cp-hue" tabindex="0" aria-label="Hue"><div class="cp-hue-thumb"></div></div>
            </div>
            <div class="cp-row">
                <span class="cp-preview"></span>
                <label class="cp-hex-field"><span>#</span><input type="text" class="cp-hex" maxlength="7" spellcheck="false" aria-label="Hex color"></label>
            </div>
            <div class="cp-swatches">${COLOR_PRESETS.map(c => `<button type="button" class="cp-swatch" data-color="${c}" style="background:${c}" title="${c}"></button>`).join("")}</div>`;

        const sv = pop.querySelector(".cp-sv");
        const svThumb = pop.querySelector(".cp-sv-thumb");
        const hue = pop.querySelector(".cp-hue");
        const hueThumb = pop.querySelector(".cp-hue-thumb");
        const preview = pop.querySelector(".cp-preview");
        const hexInput = pop.querySelector(".cp-hex");

        const currentHex = () => colorMath.rgbToHex(colorMath.hsvToRgb(hsv));

        function render(updateHexField = true) {
            const hex = currentHex();
            sv.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent), hsl(${hsv.h}, 100%, 50%)`;
            svThumb.style.left = `${hsv.s * 100}%`;
            svThumb.style.top = `${(1 - hsv.v) * 100}%`;
            svThumb.style.background = hex;
            hueThumb.style.left = `${(hsv.h / 360) * 100}%`;
            hueThumb.style.background = `hsl(${hsv.h}, 100%, 50%)`;
            preview.style.background = hex;
            if (updateHexField) hexInput.value = hex.slice(1).toUpperCase();
        }

        // input = live preview while dragging; change = one undo step when the gesture ends
        function emit(type) {
            target.apply(currentHex(), type);
        }

        function dragOn(el, onMove) {
            el.addEventListener("pointerdown", (e) => {
                el.setPointerCapture(e.pointerId);
                const move = (ev) => { const r = el.getBoundingClientRect(); onMove(ev, r); render(); emit("input"); };
                move(e);
                const up = () => {
                    el.removeEventListener("pointermove", move);
                    el.removeEventListener("pointerup", up);
                    el.removeEventListener("pointercancel", up);
                    emit("change");
                };
                el.addEventListener("pointermove", move);
                el.addEventListener("pointerup", up);
                el.addEventListener("pointercancel", up);
                e.preventDefault();
            });
        }

        const clamp01 = (v) => Math.max(0, Math.min(1, v));
        dragOn(sv, (e, r) => {
            hsv.s = clamp01((e.clientX - r.left) / r.width);
            hsv.v = 1 - clamp01((e.clientY - r.top) / r.height);
        });
        dragOn(hue, (e, r) => { hsv.h = clamp01((e.clientX - r.left) / r.width) * 359.9; });

        // Arrow keys nudge the square / hue for keyboard users.
        sv.addEventListener("keydown", (e) => {
            const step = e.shiftKey ? 0.1 : 0.02;
            const moves = { ArrowLeft: ["s", -step], ArrowRight: ["s", step], ArrowUp: ["v", step], ArrowDown: ["v", -step] };
            if (!moves[e.key]) return;
            e.preventDefault();
            const [k, d] = moves[e.key];
            hsv[k] = clamp01(hsv[k] + d);
            render(); emit("input"); emit("change");
        });
        hue.addEventListener("keydown", (e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            hsv.h = (hsv.h + (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 10 : 2) + 360) % 360;
            render(); emit("input"); emit("change");
        });

        const applyHex = () => {
            const rgb = colorMath.hexToRgb(hexInput.value);
            if (!rgb) { render(); return; } // invalid: snap back to the current color
            hsv = colorMath.rgbToHsv(rgb);
            render(); emit("input"); emit("change");
        };
        hexInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") { e.preventDefault(); applyHex(); }
            if (e.key === "Escape") { e.stopPropagation(); closeColorPicker(); target.anchor.focus(); }
        });
        hexInput.addEventListener("blur", applyHex);

        pop.querySelectorAll(".cp-swatch").forEach(btn => btn.addEventListener("click", () => {
            hsv = colorMath.rgbToHsv(colorMath.hexToRgb(btn.dataset.color));
            render(); emit("input"); emit("change");
        }));

        const eyedrop = pop.querySelector(".cp-eyedrop");
        if (eyedrop) eyedrop.addEventListener("click", async () => {
            try {
                const result = await new window.EyeDropper().open();
                const rgb = colorMath.hexToRgb(result.sRGBHex);
                if (rgb) { hsv = colorMath.rgbToHsv(rgb); render(); emit("input"); emit("change"); }
            } catch (err) { /* cancelled */ }
        });

        pop.addEventListener("keydown", (e) => {
            if (e.key === "Escape") { e.stopPropagation(); closeColorPicker(); target.anchor.focus(); }
        });

        document.body.appendChild(pop);
        const r = target.anchor.getBoundingClientRect();
        const pw = pop.offsetWidth, ph = pop.offsetHeight;
        // Open to the left of the properties panel so it doesn't cover the controls.
        let left = r.right - pw;
        let top = r.bottom + 6;
        if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
        pop.style.left = `${Math.max(8, Math.min(left, window.innerWidth - pw - 8))}px`;
        pop.style.top = `${top}px`;
        colorPopover = pop;
        colorPopoverTarget = target;
        target.anchor.setAttribute("aria-expanded", "true");
        render();
        sv.focus();
    }

    if (textColorSwatch) {
        textColorSwatch.addEventListener("click", () => colorPopover ? closeColorPicker() : openColorPicker());
        window.addEventListener("pointerdown", (e) => {
            const anchor = colorPopoverTarget && colorPopoverTarget.anchor;
            if (colorPopover && !colorPopover.contains(e.target) && !(anchor && anchor.contains(e.target))) closeColorPicker();
        });
        window.addEventListener("resize", () => { if (!isTouchUi()) closeColorPicker(); });
        setColorSwatch(textColorInput.value);
    }

    // The pickers edit the selected box; close them when the selection goes away.
    store.subscribe("signatures:doc_updated", () => {
        if (!getSelectedTextItem()) {
            closeFontPicker();
            if (colorPopoverTarget === textColorTarget) closeColorPicker();
        }
    });

    // --- Action Processing ---
    processActionBtn.addEventListener("click", () => {
        const doc = store.state.document;
        // Merge mode's input is store.state.merge.files (from the dedicated "Add PDFs to Merge"
        // dropzone), not store.state.document -- that's only ever set by the single-file upload
        // card above it. Merge has its own "at least one file" check further down; this guard was
        // blocking every merge whose files came solely from the merge dropzone (the normal case).
        if (store.state.currentMode !== "merge" && !doc.fileId && !doc.fileObj) {
            showStatus("Please upload a PDF file first.", "error");
            return;
        }

        showStatus(null);
        actionSpinner.classList.remove("hidden");
        processActionBtn.disabled = true;

        const formData = new FormData();
        if (doc.fileId) formData.append("file_id", doc.fileId);
        if (doc.fileObj) formData.append("file", doc.fileObj);

        if (pdfPasswordInput.value) {
            formData.append("password", pdfPasswordInput.value);
        }

        let endpoint = "";

        if (store.state.currentMode === "sign") {
            const activeSigs = store.state.signature.activeSignaturesOnDoc;
            if (!activeSigs || activeSigs.length === 0) {
                showStatus("Add a signature, text, drawing or check mark to the document first.", "error");
                actionSpinner.classList.add("hidden");
                processActionBtn.disabled = false;
                return;
            }

            endpoint = "/api/sign";

            formData.append("signatures_json", JSON.stringify(buildOverlaysPayload(activeSigs)));
            if (customOutputFilenameInput && customOutputFilenameInput.value.trim()) {
                formData.append("custom_filename", customOutputFilenameInput.value.trim());
            }

        } else if (store.state.currentMode === "duplicate") {
            endpoint = "/api/duplicate";
            formData.append("pages_spec", dupPagesInput.value);
            formData.append("count", dupCountInput.value);
            const repeatSeq = document.querySelector('input[name="dupSequence"]:checked').value;
            formData.append("repeat_sequence", repeatSeq);
        if (customOutputFilenameInput && customOutputFilenameInput.value.trim()) {
            formData.append("custom_filename", customOutputFilenameInput.value.trim());
        }

        } else if (store.state.currentMode === "merge") {
            const mergeFiles = store.state.merge.files;
            if (!mergeFiles || mergeFiles.length === 0) {
                showStatus("Please add at least one PDF file to merge.", "error");
                actionSpinner.classList.add("hidden");
                processActionBtn.disabled = false;
                return;
            }
            endpoint = "/api/merge";
            const itemsPayload = mergeFiles.map(f => ({
                file_id: f.fileId,
                password: f.password || null,
                pages_spec: f.pagesSpec || null
            }));
            formData.append("items_json", JSON.stringify(itemsPayload));
            if (customOutputFilenameInput && customOutputFilenameInput.value.trim()) {
                formData.append("custom_filename", customOutputFilenameInput.value.trim());
            }

        } else if (store.state.currentMode === "remove") {
            if (removeSpecError || pagesToRemove.size === 0) {
                showStatus(removeSpecError || "Choose at least one page to remove.", "error");
                actionSpinner.classList.add("hidden");
                processActionBtn.disabled = false;
                return;
            }
            endpoint = "/api/remove-pages";
            formData.append("pages_spec", formatRemoveSpec(pagesToRemove).replace(/\s/g, ""));
            if (customOutputFilenameInput && customOutputFilenameInput.value.trim()) {
                formData.append("custom_filename", customOutputFilenameInput.value.trim());
            }

        } else if (store.state.currentMode === "clone") {
            endpoint = "/api/clone";
            if (customOutputFilenameInput && customOutputFilenameInput.value.trim()) {
                formData.append("custom_filename", customOutputFilenameInput.value.trim());
            }
        }


        fetch(endpoint, {
            method: "POST",
            body: formData
        })
        .then(response => {
            if (!response.ok) {
                return response.json()
                    .then(err => { throw new Error(err.error || "Operation failed."); })
                    .catch(err => {
                        if (err.message && !err.message.includes("is not valid JSON") && !err.message.includes("Unexpected token")) {
                            throw err;
                        }
                        throw new Error(`Server Error (${response.status}): ${response.statusText}`);
                    });
            }
            return response.blob();
        })
        .then(blob => {
            const customVal = customOutputFilenameInput ? customOutputFilenameInput.value.trim() : "";
            let fileName = customVal;
            if (fileName) {
                if (!fileName.toLowerCase().endsWith(".pdf")) fileName += ".pdf";
            } else {
                fileName = `${store.state.currentMode}_${asPdfName(doc.filename)}`;
            }
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => a.remove(), 1000);

            showSaveResult({ blob, url, fileName, mode: store.state.currentMode });
        })
        .catch(err => {
            showStatus(err.message, "error");
        })
        .finally(() => {
            actionSpinner.classList.add("hidden");
            processActionBtn.disabled = false;
        });
    });

    // --- Figma-Style Infinite Canvas: Free Pan & Zoom ---
    // The page is positioned with a translate + scale transform rather than by scrolling the
    // viewport, so it can be dragged anywhere in the stage (scrolling clamps it to the edges).
    // Left-drag on anything that isn't a placed item pans; middle/right-drag, Space+drag and the
    // Hand tool pan from anywhere. Trackpad two-finger scroll pans, pinch / ⌘-scroll zooms toward
    // the cursor. screenToDocument() reads getBoundingClientRect(), so it follows the transform.
    const togglePanToolBtn = document.getElementById("togglePanToolBtn");
    const PAN_THRESHOLD_PX = 3;
    let isPanModeActive = false;
    let isPanning = false;
    let panPending = null; // { button, startX, startY, onEmpty } until the pointer moves past the threshold
    let panStartX = 0, panStartY = 0;
    let panOriginX = 0, panOriginY = 0;
    let panX = 0, panY = 0;
    let zoomLevel = 1.0;
    let suppressNextClick = false;

    function applyStageTransform() {
        if (!pdfCanvasContainer) return;
        pdfCanvasContainer.style.transformOrigin = "0 0";
        pdfCanvasContainer.style.transform = `translate(${panX}px, ${panY}px) scale(${zoomLevel})`;
    }

    // A field that takes typed text. Checkboxes, sliders and the like keep focus after a click,
    // but must not swallow tool shortcuts or Esc.
    function isTypingTarget(el) {
        if (!el) return false;
        if (el.tagName === "INPUT") {
            return !["checkbox", "radio", "range", "button", "submit", "reset", "color", "file"].includes((el.type || "").toLowerCase());
        }
        return ["TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable;
    }

    // --- Bottom Tool Bar ---
    const toolMoveBtn = document.getElementById("toolMoveBtn");
    const toolStampBtn = document.getElementById("toolStampBtn");
    const toolNewSigBtn = document.getElementById("toolNewSigBtn");
    const toolPreviewBtn = document.getElementById("toolPreviewBtn");

    function syncToolbar() {
        if (toolMoveBtn) toolMoveBtn.classList.toggle("active", !isPanModeActive && !isStampModeActive && !activeInkTool);
        if (toolStampBtn) toolStampBtn.classList.toggle("active", isStampModeActive);
        if (toolPenBtn) toolPenBtn.classList.toggle("active", !isPanModeActive && activeInkTool === "pen");
        if (toolMarkBtn) toolMarkBtn.classList.toggle("active", !isPanModeActive && activeInkTool === "mark");
        if (toolEraserBtn) toolEraserBtn.classList.toggle("active", !isPanModeActive && activeInkTool === "eraser");
        if (toolRedactBtn) toolRedactBtn.classList.toggle("active", !isPanModeActive && activeInkTool === "redact");
    }

    function selectMoveTool() {
        if (isPanModeActive) setPanMode(false);
        if (isStampModeActive) setStampMode(false);
        setInkTool(null);
        syncToolbar();
    }

    // Stamp the active signature (or the first saved one); with none saved, open the studio.
    function selectStampTool() {
        const saved = store.state.signature.savedSignatures || [];
        const active = store.state.signature.activeDataUrl;
        if (!saved.length && !active) {
            if (openSigStudioBtn) openSigStudioBtn.click();
            return;
        }
        if (!active) store.setActiveSignature(saved[0].dataUrl);
        if (isPanModeActive) setPanMode(false);
        setStampMode(true);
    }

    if (toolMoveBtn) toolMoveBtn.addEventListener("click", selectMoveTool);
    if (toolStampBtn) toolStampBtn.addEventListener("click", () => isStampModeActive ? selectMoveTool() : selectStampTool());
    if (toolNewSigBtn) toolNewSigBtn.addEventListener("click", () => openSigStudioBtn && openSigStudioBtn.click());
    if (toolPreviewBtn) toolPreviewBtn.addEventListener("click", () => openFullPreviewBtn && openFullPreviewBtn.click());
    if (toolPasteBtn) toolPasteBtn.addEventListener("click", () => pasteItem());

    // Figma-style single-key tool shortcuts.
    window.addEventListener("keydown", (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
        if (isTypingTarget(document.activeElement)) return;
        if (sigStudioModal && !sigStudioModal.classList.contains("hidden")) return;
        const key = e.key.toLowerCase();
        if (key === "v") selectMoveTool();
        else if (key === "h") setPanMode(!isPanModeActive);
        else if (key === "t" && store.state.currentMode === "sign") { e.preventDefault(); addTextBtn && addTextBtn.click(); }
        else if (key === "s" && store.state.currentMode === "sign") selectStampTool();
        else if (key === "p" && store.state.currentMode === "sign") setInkTool(activeInkTool === "pen" ? null : "pen");
        else if (key === "e" && store.state.currentMode === "sign") toggleEraserTool();
        else if (key === "r" && store.state.currentMode === "sign") setInkTool(activeInkTool === "redact" ? null : "redact");
        else if (key === "i" && store.state.currentMode === "sign") setColorPicking(!colorPicking);
        else if ((key === "k" || key === "x") && store.state.currentMode === "sign") {
            setMarkShape(key === "k" ? "check" : "cross");
            setInkTool("mark");
        }
    });

    function setPanMode(active) {
        isPanModeActive = active;
        if (togglePanToolBtn) {
            togglePanToolBtn.classList.toggle("active", active);
        }
        if (stageViewport) {
            stageViewport.classList.toggle("pan-active", active);
        }
        if (active && isStampModeActive) {
            setStampMode(false);
        }
        syncToolbar();
    }

    if (togglePanToolBtn) {
        togglePanToolBtn.addEventListener("click", () => setPanMode(!isPanModeActive));
    }

    // Spacebar Key Hold for Temporary Figma Pan Mode
    window.addEventListener("keydown", (e) => {
        if (e.code === "Space" && !isTypingTarget(document.activeElement)) {
            e.preventDefault();
            if (!isPanModeActive) setPanMode(true);
        }
    });

    window.addEventListener("keyup", (e) => {
        if (e.code === "Space" && isPanModeActive) {
            setPanMode(false);
        }
    });

    function beginPan(clientX, clientY) {
        isPanning = true;
        stageViewport.classList.add("is-panning");
        panStartX = clientX;
        panStartY = clientY;
        panOriginX = panX;
        panOriginY = panY;
    }

    // Touch points currently down on the stage (pointerId -> {x, y}); two of them make a pinch.
    const stageTouches = new Map();
    let pinch = null; // { startDist, startZoom, lastMidX, lastMidY }

    function stagePinchActive() {
        return !!pinch;
    }

    function touchMidAndDist() {
        const [a, b] = [...stageTouches.values()];
        return { midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    }

    if (stageViewport) {
        // Pointer events (mouse, finger and stylus alike). Capture phase so the Hand tool / middle
        // button pan, and a two-finger pinch, win even when pressed on a placed item, before that
        // item's own drag handler sees the event.
        // A pinch or drag may end without the browser sending a click; never let that leftover
        // "ignore the next click" eat a later, unrelated tap.
        window.addEventListener("pointerdown", () => { suppressNextClick = false; }, true);

        stageViewport.addEventListener("pointerdown", (e) => {
            if (!e.target.closest(".item-context-menu")) closeItemContextMenu();
            if (e.pointerType === "touch") {
                stageTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
                if (stageTouches.size === 2) {
                    // Second finger: switch from whatever the first one started to pinch-zoom.
                    panPending = null;
                    isPanning = false;
                    const { midX, midY, dist } = touchMidAndDist();
                    pinch = { startDist: dist, startZoom: zoomLevel, lastMidX: midX, lastMidY: midY };
                    e.stopImmediatePropagation();
                    return;
                }
            }
            if (isPanModeActive || e.button === 1) {
                beginPan(e.clientX, e.clientY);
                e.stopPropagation();
            }
        }, true);

        // Stop text selection / native image drag on a press, as before. Done on the compatibility
        // mousedown rather than pointerdown so window-level outside-click handlers still run.
        stageViewport.addEventListener("mousedown", (e) => {
            if (e.button === 1 || (e.button === 0 && !e.target.closest(".signature-overlay"))) e.preventDefault();
        });

        stageViewport.addEventListener("pointerdown", (e) => {
            if (pinch || isPanning || e.target.closest(".signature-overlay")) return;
            if (e.button !== 0 && e.button !== 2) return;
            // Don't start a pan until the pointer actually moves, so a plain click/tap still
            // stamps (stamp mode) or deselects (everywhere else).
            panPending = { button: e.button, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
                           threshold: e.pointerType === "mouse" ? PAN_THRESHOLD_PX : 10 };
        });

        // Right-click on the page/background never shows the browser menu; placed items show
        // their own (see openItemContextMenu).
        stageViewport.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            // On the page itself (not an item, which has its own menu): offer Paste here.
            if (store.state.currentMode === "sign" && !e.target.closest(".signature-overlay")
                && e.target.closest("#pdfCanvasContainer")) {
                openPageContextMenu(e.clientX, e.clientY);
            }
        });

        window.addEventListener("pointermove", (e) => {
            if (stageTouches.has(e.pointerId)) stageTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pinch) {
                if (stageTouches.size < 2) return;
                const { midX, midY, dist } = touchMidAndDist();
                // Pan with the fingers' midpoint, then zoom around it.
                panX += midX - pinch.lastMidX;
                panY += midY - pinch.lastMidY;
                pinch.lastMidX = midX;
                pinch.lastMidY = midY;
                setStageZoom(pinch.startZoom * dist / pinch.startDist, midX, midY);
                return;
            }
            if (panPending && !isPanning) {
                if (e.pointerId !== panPending.pointerId) return;
                const moved = Math.hypot(e.clientX - panPending.startX, e.clientY - panPending.startY);
                if (moved < panPending.threshold) return;
                beginPan(panPending.startX, panPending.startY);
            }
            if (!isPanning) return;
            panX = panOriginX + (e.clientX - panStartX);
            panY = panOriginY + (e.clientY - panStartY);
            applyStageTransform();
        });

        const endStageTouch = (e) => {
            if (!stageTouches.delete(e.pointerId)) return;
            if (pinch && stageTouches.size < 2) {
                pinch = null;
                // Lifting the fingers must not count as a tap (stamp / mark / deselect).
                suppressNextClick = true;
                panPending = null;
            }
        };
        window.addEventListener("pointercancel", (e) => {
            endStageTouch(e);
            if (isPanning) {
                isPanning = false;
                stageViewport.classList.remove("is-panning");
            }
            panPending = null;
        });

        window.addEventListener("pointerup", (e) => {
            const wasPinch = !!pinch;
            endStageTouch(e);
            if (wasPinch) return;
            if (isPanning) {
                isPanning = false;
                stageViewport.classList.remove("is-panning");
                // A drag that started on the page must not also count as a stamp click.
                if (panPending && panPending.button === 0) suppressNextClick = true;
            } else if (panPending && panPending.button === 0 && !isStampModeActive && selectedSigId) {
                // Plain click on empty page/background: deselect, like Figma.
                selectedSigId = null;
                renderStageSignatures();
                // Close the inspector editors too; a still-focused textarea would swallow typing.
                if (isTypingTarget(document.activeElement)) document.activeElement.blur();
                syncTextEditor();
                syncInkPanel();
            }
            panPending = null;
        });

        window.addEventListener("click", (e) => {
            if (suppressNextClick) {
                suppressNextClick = false;
                e.stopPropagation();
                e.preventDefault();
            }
        }, true);

        // Two-finger scroll / mouse wheel over the stage pans the canvas.
        stageViewport.addEventListener("wheel", (e) => {
            if (e.ctrlKey || e.metaKey) return; // handled by the zoom interceptor below
            e.preventDefault();
            const unit = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? stageViewport.clientHeight : 1);
            const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
            const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
            panX -= dx * unit;
            panY -= dy * unit;
            applyStageTransform();
        }, { passive: false });
    }

    // --- Pen & Marks ---
    // Pen strokes and check marks are "ink" items: vector polylines (in PDF points) that core.py
    // draws as real PDF paths, so they stay sharp at any zoom, unlike a pasted image. Strokes drawn
    // close together join one item, so a handwritten word or line moves and resizes as one piece.
    const INK_JOIN_GAP = 40;      // pt: a stroke starting this close to the last pen item joins it
    const INK_MIN_STEP = 0.35;    // pt: closer pointer samples are dropped
    const MARK_SHAPES = {
        check: [[[0.12, 0.55], [0.4, 0.82], [0.9, 0.18]]],
        cross: [[[0.2, 0.2], [0.8, 0.8]], [[0.8, 0.2], [0.2, 0.8]]]
    };
    const round2 = (v) => Math.round(v * 100) / 100;

    function buildInkSvg(sig) {
        const d = (sig.strokes || []).map(s => s.length === 1
            ? `M${s[0][0]} ${s[0][1]}l0.01 0`
            : "M" + s.map(p => `${p[0]} ${p[1]}`).join("L")).join("");
        return `<svg class="ink-overlay-svg" viewBox="0 0 ${sig.baseWidth} ${sig.baseHeight}" preserveAspectRatio="none">
                    <path d="${d}" fill="none" stroke="${escapeHtml(sig.color || "#000000")}" stroke-width="${sig.lineWidth}"
                          stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    }

    // How much an item's strokes are scaled on the page (1 until it's resized).
    function inkScale(sig) {
        if (!sig.baseWidth || !sig.baseHeight) return 1;
        return Math.sqrt((sig.width / sig.baseWidth) * (sig.height / sig.baseHeight));
    }

    // Box + base-relative strokes for point lists given in page coordinates.
    function inkGeometry(pageStrokes, lineWidth) {
        const pad = lineWidth / 2 + 1;
        const all = pageStrokes.flat();
        const minX = Math.min(...all.map(p => p[0])), maxX = Math.max(...all.map(p => p[0]));
        const minY = Math.min(...all.map(p => p[1])), maxY = Math.max(...all.map(p => p[1]));
        const x = round2(minX - pad), y = round2(minY - pad);
        const width = round2(maxX - minX + 2 * pad), height = round2(maxY - minY + 2 * pad);
        return {
            x, y, width, height,
            baseWidth: width,
            baseHeight: height,
            aspectRatio: width / height,
            strokes: pageStrokes.map(s => s.map(([px, py]) => [round2(px - x), round2(py - y)]))
        };
    }

    // Chaikin corner cutting: turns jittery pointer samples into a smooth curve (still a polyline,
    // so the stage and the PDF draw exactly the same thing).
    function smoothStroke(points, passes = 2) {
        let pts = points;
        for (let n = 0; n < passes && pts.length > 2; n++) {
            const out = [pts[0]];
            for (let i = 0; i < pts.length - 1; i++) {
                const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
                out.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1], [0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]);
            }
            out.push(pts[pts.length - 1]);
            pts = out;
        }
        return pts;
    }

    function markStrokes(shape, size) {
        return MARK_SHAPES[shape].map(s => s.map(([u, v]) => [round2(u * size), round2(v * size)]));
    }

    function getSelectedInkItem() {
        const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === selectedSigId);
        return sig && sig.type === "ink" ? sig : null;
    }

    function setInkTool(tool) {
        if (tool && (store.state.currentMode !== "sign" || !store.state.document.totalPages)) {
            showStatus("Upload a PDF first, then draw or tick boxes on it.", "error");
            tool = null;
        }
        activeInkTool = tool;
        lastInkId = null;
        penSessionIds.clear();
        if (!pickingTool(tool) && colorPicking) setColorPicking(false, { quiet: true });
        if (tool && isStampModeActive) setStampMode(false);
        if (tool && isPanModeActive) setPanMode(false);
        if (stageViewport) {
            // The eraser and redaction tool draw like the pen (cursor, touch handling, hidden handles).
            stageViewport.classList.toggle("pen-active", tool === "pen" || tool === "eraser" || tool === "redact");
            stageViewport.classList.toggle("eraser-active", tool === "eraser");
            stageViewport.classList.toggle("redact-active", tool === "redact");
            stageViewport.classList.toggle("mark-active", tool === "mark");
        }
        syncInkBanner();
        syncInkPanel();
        syncToolbar();
    }

    function syncInkBanner() {
        if (!inkBanner) return;
        const tool = activeInkTool;
        inkBanner.classList.toggle("hidden", !tool);
        const touch = isTouchUi();
        const tap = touch ? "Tap" : "Click";
        let html;
        if (tool === "pen") {
            html = `Draw or write on the page${touch ? "" : " · <kbd>Esc</kbd> when done"}`;
        } else if (tool === "mark") {
            html = `${tap} a box to place a ${markSettings.shape === "check" ? "check mark" : "cross"}${touch ? "" : " · <kbd>Esc</kbd> when done"}`;
        } else if (pickingTool(tool) && colorPicking) {
            html = touch ? "Slide to a color, then lift"
                : `Click the page to pick the ${tool === "redact" ? "fill" : "eraser"} color · <kbd>Esc</kbd> to cancel`;
        } else if (tool === "redact") {
            html = `Drag over what to remove for good${touch ? "" : " · <kbd>Alt</kbd>-click to pick the fill"}`;
        } else if (tool === "eraser") {
            html = eraserSettings.auto
                ? "Paint over anything · each stroke matches the page where it starts"
                : `Paint over anything to cover it${touch ? "" : " · <kbd>Alt</kbd>-click to pick the color"}`;
        }
        if (html !== undefined) inkBannerText.innerHTML = html;
        const showSwatch = (tool === "eraser" && !eraserSettings.auto) || tool === "redact";
        if (inkBannerSwatch) {
            inkBannerSwatch.classList.toggle("hidden", !showSwatch);
            inkBannerSwatch.style.background = tool === "redact" ? redactSettings.color : eraserSettings.color;
        }
        if (inkBannerPickBtn) {
            inkBannerPickBtn.classList.toggle("hidden", !pickingTool(tool));
            inkBannerPickBtn.textContent = colorPicking ? "Cancel" : "Pick color";
        }
    }

    function setMarkShape(shape) {
        markSettings.shape = shape;
        if (activeInkTool === "mark") setInkTool("mark"); // refresh the banner text
        else syncInkPanel();
    }

    // Shows the pen/mark controls for the selected ink item, or for the active tool's next item.
    function syncInkPanel() {
        syncRedactPanel();
        if (!inkEditor) return;
        let sel = getSelectedInkItem();
        // Eraser strokes have their own panel (color from the page, size).
        syncEraserPanel(sel && sel.eraser ? sel : null);
        if (sel && sel.eraser) sel = null;
        const show = !!sel || activeInkTool === "pen" || activeInkTool === "mark";
        inkEditor.classList.toggle("hidden", !show);
        if (inkEditorHint) inkEditorHint.classList.toggle("hidden", show);
        if (!show) return;

        const isMark = sel ? !!sel.shape : activeInkTool === "mark";
        if (sel && sel.shape) {
            // The next mark matches the last one adjusted
            markSettings.size = Math.round(sel.width * 10) / 10;
            markSettings.lineRatio = (sel.lineWidth * inkScale(sel)) / sel.width;
        }
        const color = sel ? sel.color : penSettings.color;
        const width = sel ? sel.lineWidth * inkScale(sel) : (isMark ? markSettings.size * markSettings.lineRatio : penSettings.width);
        const shape = sel ? sel.shape : markSettings.shape;

        markShapeRow.classList.toggle("hidden", !isMark);
        markShapeBtns.forEach(b => b.classList.toggle("active", b.dataset.shape === shape));
        inkColorBtns.forEach(b => b.classList.toggle("active", b.dataset.color === color));
        if (document.activeElement !== inkWidthSlider) inkWidthSlider.value = width;
        inkWidthValue.textContent = `${Math.round(width * 100) / 100} pt`;
    }

    // Joins `points` (page coords) to a nearby item drawn in this pen session with the same pen on
    // the same page (the most recent one first); otherwise starts a new item.
    // `brush` is { color, width, eraser } for this stroke (the pen's settings by default).
    function commitPenStroke(points, brush = { color: penSettings.color, width: penSettings.width, eraser: false }) {
        const items = store.state.signature.activeSignaturesOnDoc;
        const page = store.state.document.currentPage;
        const lw = brush.width;
        const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
        const joinable = (t) => penSessionIds.has(t.id) && !t.shape && t.page === page
            && !!t.eraser === !!brush.eraser
            && t.color === brush.color && t.lineWidth === lw && !t.rotation
            && Math.abs(t.width - t.baseWidth) < 0.01 && Math.abs(t.height - t.baseHeight) < 0.01
            && Math.min(...xs) <= t.x + t.width + INK_JOIN_GAP && Math.max(...xs) >= t.x - INK_JOIN_GAP
            && Math.min(...ys) <= t.y + t.height + INK_JOIN_GAP && Math.max(...ys) >= t.y - INK_JOIN_GAP;
        const last = items.find(s => s.id === lastInkId);
        const target = (last && joinable(last)) ? last : [...items].reverse().find(joinable);

        if (target) {
            lastInkId = target.id;
            const existing = target.strokes.map(s => s.map(([x, y]) => [x + target.x, y + target.y]));
            store.updateSignatureOnDoc(target.id, inkGeometry([...existing, points], lw), true);
        } else {
            const sig = store.addInkToDoc({ ...inkGeometry([points], lw), color: brush.color, lineWidth: lw, page,
                                            ...(brush.eraser ? { eraser: true } : {}) });
            lastInkId = sig.id;
            penSessionIds.add(sig.id);
        }
    }

    function placeMark(clientX, clientY) {
        const doc = store.state.document;
        const pageDim = doc.pageDimensions[doc.currentPage - 1] || doc.pageDimensions[0];
        const pos = screenToDocument(clientX, clientY);
        const size = markSettings.size;
        const sig = store.addInkToDoc({
            shape: markSettings.shape,
            strokes: markStrokes(markSettings.shape, size),
            baseWidth: size,
            baseHeight: size,
            width: size,
            height: size,
            aspectRatio: 1,
            lineWidth: round2(size * markSettings.lineRatio),
            color: penSettings.color,
            page: doc.currentPage,
            x: round2(Math.max(0, Math.min(pageDim.width - size, pos.x - size / 2))),
            y: round2(Math.max(0, Math.min(pageDim.height - size, pos.y - size / 2)))
        });
        selectedSigId = sig.id;
        syncInspectorInputs(sig);
        renderStageSignatures();
    }

    if (toolPenBtn) toolPenBtn.addEventListener("click", () => setInkTool(activeInkTool === "pen" && !isPanModeActive ? null : "pen"));
    if (toolMarkBtn) toolMarkBtn.addEventListener("click", () => setInkTool(activeInkTool === "mark" && !isPanModeActive ? null : "mark"));
    if (stopInkBtn) stopInkBtn.addEventListener("click", () => setInkTool(null));
    store.subscribe("mode:changed", (mode) => { if (mode !== "sign") setInkTool(null); });
    store.subscribe("document:reset", () => setInkTool(null));
    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && activeInkTool && !isTypingTarget(document.activeElement)) setInkTool(null);
    });

    // Drawing. Capture phase on the viewport, so a stroke can start on top of an existing item
    // without dragging it; pointer events give stylus/touch support and coalesced samples.
    if (stageViewport && pdfCanvasContainer) {
        let stroke = null; // { pointerId, points, svg, line }
        const NS = "http://www.w3.org/2000/svg";

        const pagePoint = (e) => {
            const doc = store.state.document;
            const pageDim = doc.pageDimensions[doc.currentPage - 1] || doc.pageDimensions[0];
            const p = screenToDocument(e.clientX, e.clientY);
            return [Math.max(0, Math.min(pageDim.width, p.x)), Math.max(0, Math.min(pageDim.height, p.y))];
        };

        const wantsPen = (e) => (activeInkTool === "pen" || activeInkTool === "eraser" || activeInkTool === "redact") && !isPanModeActive && !isPanning
            && e.button === 0 && !!e.target.closest("#pdfCanvasContainer");

        let pick = null; // { pointerId } while picking the eraser color with a pressed pointer
        let rdrag = null; // { pointerId, start, end, el } while dragging out a redaction box

        const redactRect = () => {
            const [x0, y0] = rdrag.start, [x1, y1] = rdrag.end;
            return { x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
        };
        const layoutRedactLive = () => {
            const r = redactRect(), k = getScaleFactor();
            Object.assign(rdrag.el.style, { left: `${r.x * k}px`, top: `${r.y * k}px`, width: `${r.width * k}px`, height: `${r.height * k}px` });
        };

        stageViewport.addEventListener("pointerdown", (e) => {
            if (!wantsPen(e)) return;
            e.preventDefault();
            e.stopPropagation();
            closeItemContextMenu();
            stageViewport.setPointerCapture(e.pointerId);

            // Eraser color picking: Pick mode, or Alt/Option-click while erasing. The color is
            // taken where the pointer is released, so a finger can slide to the exact spot while
            // the magnifier (shown above the finger) previews it.
            if (pickingTool(activeInkTool) && (colorPicking || e.altKey)) {
                pick = { pointerId: e.pointerId };
                showColorLoupe(e.clientX, e.clientY, e.pointerType);
                return;
            }

            if (activeInkTool === "redact") {
                const start = pagePoint(e);
                const el = document.createElement("div");
                el.className = "redact-live";
                el.style.setProperty("--redact-fill", redactSettings.color);
                pdfCanvasContainer.appendChild(el);
                rdrag = { pointerId: e.pointerId, start, end: start, el };
                layoutRedactLive();
                return;
            }

            const brush = activeInkTool === "eraser"
                ? { color: (eraserSettings.auto && pageColorAt(e.clientX, e.clientY)) || eraserSettings.color,
                    width: eraserSettings.width, eraser: true }
                : { color: penSettings.color, width: penSettings.width, eraser: false };

            const doc = store.state.document;
            const pageDim = doc.pageDimensions[doc.currentPage - 1] || doc.pageDimensions[0];
            const svg = document.createElementNS(NS, "svg");
            svg.setAttribute("class", "ink-live-svg");
            svg.setAttribute("viewBox", `0 0 ${pageDim.width} ${pageDim.height}`);
            svg.style.width = `${pdfPageImg.clientWidth}px`;
            svg.style.height = `${pdfPageImg.clientHeight}px`;
            const line = document.createElementNS(NS, "polyline");
            line.setAttribute("fill", "none");
            line.setAttribute("stroke", brush.color);
            line.setAttribute("stroke-width", brush.width);
            line.setAttribute("stroke-linecap", "round");
            line.setAttribute("stroke-linejoin", "round");
            svg.appendChild(line);
            pdfCanvasContainer.appendChild(svg);

            const first = pagePoint(e);
            stroke = { pointerId: e.pointerId, points: [first], svg, line, brush };
            line.setAttribute("points", `${first[0]},${first[1]} ${first[0] + 0.01},${first[1]}`);
        }, true);

        // Belt and braces: browsers that still send a compatibility mousedown must not start a
        // drag or pan underneath the pen.
        stageViewport.addEventListener("mousedown", (e) => {
            if (wantsPen(e)) { e.preventDefault(); e.stopPropagation(); }
        }, true);

        stageViewport.addEventListener("pointermove", (e) => {
            // Picking: the magnifier follows the pointer (hover with a mouse, or a pressed finger).
            if (pickingTool(activeInkTool) && (pick ? e.pointerId === pick.pointerId : (colorPicking || e.altKey) && e.pointerType === "mouse")) {
                if (e.target.closest("#pdfCanvasContainer") || pick) showColorLoupe(e.clientX, e.clientY, e.pointerType);
                else hideColorLoupe();
                return;
            }
            if (colorLoupe && !colorLoupe.classList.contains("hidden") && !pick) hideColorLoupe();
            if (rdrag && e.pointerId === rdrag.pointerId) {
                if (stagePinchActive()) { rdrag.el.remove(); rdrag = null; return; }
                rdrag.end = pagePoint(e);
                layoutRedactLive();
                return;
            }
            if (!stroke || e.pointerId !== stroke.pointerId) return;
            if (stagePinchActive()) {
                // A second finger went down: this is a pinch-zoom, not handwriting.
                stroke.svg.remove();
                stroke = null;
                return;
            }
            const samples = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
            let added = false;
            (samples.length ? samples : [e]).forEach(ev => {
                const p = pagePoint(ev);
                const last = stroke.points[stroke.points.length - 1];
                if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= INK_MIN_STEP / zoomLevel) {
                    stroke.points.push(p);
                    added = true;
                }
            });
            if (added) stroke.line.setAttribute("points", stroke.points.map(p => `${p[0]},${p[1]}`).join(" "));
        });

        const endStroke = (e) => {
            if (pick && e.pointerId === pick.pointerId) {
                pick = null;
                hideColorLoupe();
                if (e.type === "pointercancel") return;
                const hex = pageColorAt(e.clientX, e.clientY);
                if (hex && activeInkTool === "redact") setRedactColor(hex);
                else if (hex) setEraserColor(hex, { fromPage: true });
                setColorPicking(false);
                return;
            }
            if (rdrag && e.pointerId === rdrag.pointerId) {
                const r = redactRect();
                rdrag.el.remove();
                const at = rdrag.start;
                rdrag = null;
                if (e.type === "pointercancel") return;
                placeRedaction(r, at);
                return;
            }
            if (!stroke || e.pointerId !== stroke.pointerId) return;
            const { points, svg, brush } = stroke;
            stroke = null;
            svg.remove();
            if (e.type === "pointercancel") return;
            commitPenStroke(smoothStroke(points).map(([x, y]) => [round2(x), round2(y)]), brush);
        };
        stageViewport.addEventListener("pointerup", endStroke);
        stageViewport.addEventListener("pointercancel", endStroke);

        // Check marks: click empty page to place; clicking an existing item still selects/moves it.
        pdfCanvasContainer.addEventListener("click", (e) => {
            if (activeInkTool !== "mark" || isPanModeActive || store.state.currentMode !== "sign") return;
            if (e.target.closest(".signature-overlay")) return;
            placeMark(e.clientX, e.clientY);
        });
    }

    markShapeBtns.forEach(btn => btn.addEventListener("click", () => {
        const shape = btn.dataset.shape;
        setMarkShape(shape);
        const sel = getSelectedInkItem();
        if (sel && sel.shape && sel.shape !== shape) {
            store.updateSignatureOnDoc(sel.id, { shape, strokes: markStrokes(shape, sel.baseWidth) }, true);
        }
    }));

    // Color is shared by the pen and marks.
    inkColorBtns.forEach(btn => btn.addEventListener("click", () => {
        penSettings.color = btn.dataset.color;
        lastInkId = null;
        const sel = getSelectedInkItem();
        if (sel) store.updateSignatureOnDoc(sel.id, { color: btn.dataset.color }, true);
        else syncInkPanel();
    }));

    if (inkWidthSlider) {
        // "input" fires continuously while dragging: one undo step per drag
        let widthSnapshotTaken = false;
        inkWidthSlider.addEventListener("input", () => {
            const v = parseFloat(inkWidthSlider.value) || 1.5;
            inkWidthValue.textContent = `${v} pt`;
            const sel = getSelectedInkItem();
            if (sel) {
                if (!widthSnapshotTaken) { store.recordStateSnapshot(); widthSnapshotTaken = true; }
                store.updateSignatureOnDoc(sel.id, { lineWidth: round2(v / inkScale(sel)) });
            } else if (activeInkTool === "mark") {
                markSettings.lineRatio = v / markSettings.size;
            } else {
                penSettings.width = v;
                lastInkId = null;
            }
        });
        inkWidthSlider.addEventListener("change", () => { widthSnapshotTaken = false; inkWidthSlider.blur(); });
    }

    // --- Eraser ---
    // Color of the rendered page (not the items on it) at a screen point, as #rrggbb; null when
    // outside the page. Averages a 3x3 pixel patch so anti-aliased text edges don't skew it.
    let pageSampler = { src: null, ctx: null, w: 0, h: 0 };
    function pageColorAt(clientX, clientY) {
        const img = pdfPageImg;
        if (!img || !img.naturalWidth) return null;
        const rect = img.getBoundingClientRect();
        const u = (clientX - rect.left) / rect.width;
        const v = (clientY - rect.top) / rect.height;
        if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null;
        if (pageSampler.src !== img.src) {
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            ctx.drawImage(img, 0, 0);
            pageSampler = { src: img.src, ctx, w: canvas.width, h: canvas.height };
        }
        const { ctx, w, h } = pageSampler;
        const x = Math.min(w - 1, Math.max(0, Math.floor(u * w)));
        const y = Math.min(h - 1, Math.max(0, Math.floor(v * h)));
        const x0 = Math.max(0, x - 1), y0 = Math.max(0, y - 1);
        const pw = Math.min(3, w - x0), ph = Math.min(3, h - y0);
        const data = ctx.getImageData(x0, y0, pw, ph).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
        return colorMath.rgbToHex({ r: r / n, g: g / n, b: b / n });
    }

    function showColorLoupe(clientX, clientY, pointerType) {
        if (!colorLoupe) return;
        const hex = pageColorAt(clientX, clientY);
        if (!hex) { hideColorLoupe(); return; }
        colorLoupe.querySelector(".loupe-swatch").style.background = hex;
        colorLoupe.querySelector(".loupe-hex").textContent = hex.toUpperCase();
        // Above a fingertip so it isn't hidden under it; beside a mouse pointer.
        const dy = pointerType === "mouse" ? 22 : -78;
        const dx = pointerType === "mouse" ? 18 : -40;
        colorLoupe.style.left = `${Math.max(8, Math.min(window.innerWidth - 120, clientX + dx))}px`;
        colorLoupe.style.top = `${Math.max(8, clientY + dy)}px`;
        colorLoupe.classList.remove("hidden");
    }

    function hideColorLoupe() {
        if (colorLoupe) colorLoupe.classList.add("hidden");
    }

    // Tools whose color can be picked from the page.
    function pickingTool(tool) {
        return tool === "eraser" || tool === "redact";
    }

    // Starts/stops picking a color from the page for `tool` (the current eraser/redact tool, or
    // the eraser): the next press on the page samples the color under it.
    function setColorPicking(on, { quiet = false, tool = null } = {}) {
        const want = tool || (pickingTool(activeInkTool) ? activeInkTool : "eraser");
        if (on && activeInkTool !== want) {
            setInkTool(want);
            if (activeInkTool !== want) return; // no document open
        }
        colorPicking = !!on;
        if (stageViewport) stageViewport.classList.toggle("color-picking", colorPicking);
        if (!colorPicking) hideColorLoupe();
        if (eraserControls.pickBtn) eraserControls.pickBtn.classList.toggle("active", colorPicking && activeInkTool === "eraser");
        if (redactControls.pickBtn) redactControls.pickBtn.classList.toggle("active", colorPicking && activeInkTool === "redact");
        if (!quiet) syncInkBanner();
    }

    // Sets the color for the next eraser strokes, and for a selected eraser item.
    function setEraserColor(hex, { fromPage = false, record = true } = {}) {
        hex = hex.toLowerCase();
        eraserSettings.color = hex;
        if (fromPage && eraserSettings.auto) {
            eraserSettings.auto = false; // picking a color means "use this one"
            if (eraserControls.auto) eraserControls.auto.checked = false;
        }
        if (record) {
            eraserRecents = [hex, ...eraserRecents.filter(c => c !== hex)].filter(c => c !== "#ffffff").slice(0, 5);
            try { localStorage.setItem(ERASER_RECENTS_KEY, JSON.stringify(eraserRecents)); } catch (e) { /* storage blocked */ }
        }
        lastInkId = null;
        const sel = getSelectedInkItem();
        if (sel && sel.eraser && sel.color !== hex) store.updateSignatureOnDoc(sel.id, { color: hex }, record);
        syncInkPanel();
        syncInkBanner();
    }

    function syncEraserPanel(selEraser) {
        if (!eraserControls.editor) return;
        const show = !!selEraser || activeInkTool === "eraser";
        eraserControls.editor.classList.toggle("hidden", !show);
        if (eraserControls.hint) eraserControls.hint.classList.toggle("hidden", show);
        if (!show) return;
        const color = selEraser ? selEraser.color : eraserSettings.color;
        const width = selEraser ? selEraser.lineWidth * inkScale(selEraser) : eraserSettings.width;
        const auto = !selEraser && eraserSettings.auto;
        eraserControls.swatch.style.background = color;
        eraserControls.swatch.classList.toggle("auto", auto);
        eraserControls.hex.textContent = auto ? "Matches the page" : color.toUpperCase();
        eraserControls.auto.checked = eraserSettings.auto;
        if (document.activeElement !== eraserControls.width) eraserControls.width.value = width;
        eraserControls.widthValue.textContent = `${Math.round(width * 10) / 10} pt`;
        eraserControls.pickBtn.classList.toggle("active", colorPicking);
        const presets = ["#ffffff", ...eraserRecents];
        eraserControls.presets.innerHTML = presets.map(c =>
            `<button type="button" class="eraser-preset${c === color && !auto ? " active" : ""}" data-color="${c}" style="background:${c}" title="${c.toUpperCase()}"></button>`).join("");
    }

    const eraserColorTarget = {
        label: "Eraser color",
        get anchor() { return eraserControls.swatch; },
        value: () => eraserSettings.color,
        apply: (hex, type) => setEraserColor(hex, { record: type === "change" })
    };

    function toggleEraserTool() {
        setInkTool(activeInkTool === "eraser" && !isPanModeActive ? null : "eraser");
    }

    if (toolEraserBtn) toolEraserBtn.addEventListener("click", toggleEraserTool);
    if (inkBannerPickBtn) inkBannerPickBtn.addEventListener("click", () => setColorPicking(!colorPicking));
    if (eraserControls.pickBtn) eraserControls.pickBtn.addEventListener("click", () =>
        setColorPicking(!(colorPicking && activeInkTool === "eraser"), { tool: "eraser" }));
    if (eraserControls.swatch) eraserControls.swatch.addEventListener("click", () => {
        if (colorPopoverTarget === eraserColorTarget) closeColorPicker();
        else openColorPicker(eraserColorTarget);
    });
    if (eraserControls.presets) eraserControls.presets.addEventListener("click", (e) => {
        const btn = e.target.closest(".eraser-preset");
        if (!btn) return;
        if (eraserSettings.auto) { eraserSettings.auto = false; }
        setEraserColor(btn.dataset.color);
    });
    if (eraserControls.auto) eraserControls.auto.addEventListener("change", () => {
        eraserSettings.auto = eraserControls.auto.checked;
        if (eraserSettings.auto) setColorPicking(false, { quiet: true });
        syncInkPanel();
        syncInkBanner();
    });
    if (eraserControls.width) {
        let snapshotTaken = false;
        eraserControls.width.addEventListener("input", () => {
            const v = parseFloat(eraserControls.width.value) || 12;
            eraserControls.widthValue.textContent = `${v} pt`;
            const sel = getSelectedInkItem();
            if (sel && sel.eraser) {
                if (!snapshotTaken) { store.recordStateSnapshot(); snapshotTaken = true; }
                store.updateSignatureOnDoc(sel.id, { lineWidth: round2(v / inkScale(sel)) });
            } else {
                eraserSettings.width = v;
                lastInkId = null;
            }
        });
        eraserControls.width.addEventListener("change", () => { snapshotTaken = false; eraserControls.width.blur(); });
    }
    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && colorPicking) {
            e.stopImmediatePropagation(); // cancel picking only; stay in the eraser
            setColorPicking(false);
        }
    }, true);
    // Alt/Option held while erasing: show the magnifier straight away.
    window.addEventListener("keyup", (e) => { if (e.key === "Alt" && !colorPicking) hideColorLoupe(); });

    // --- Redact ---
    // Boxes dragged over content that must be removed for good. On the stage they're the fill
    // color with a hatch (so they read as "will be removed", not as a drawn rectangle); on save
    // core.apply_redactions deletes the text, image pixels and drawings under them.
    function buildRedactFill(sig) {
        return `<div class="redact-fill" style="--redact-fill:${escapeHtml(sig.color || "#000000")}" title="Removed for good when you save"></div>`;
    }

    function getSelectedRedactItem() {
        const sig = store.state.signature.activeSignaturesOnDoc.find(s => s.id === selectedSigId);
        return sig && sig.type === "redact" ? sig : null;
    }

    // r: the dragged box in page points. A tap (no real drag) drops a default-size box centered there.
    function placeRedaction(r, at) {
        const doc = store.state.document;
        const pageDim = doc.pageDimensions[doc.currentPage - 1] || doc.pageDimensions[0];
        let { x, y, width, height } = r;
        if (width < 4 && height < 4) {
            width = 120;
            height = 20;
            x = at[0] - width / 2;
            y = at[1] - height / 2;
        }
        width = Math.max(2, width);
        height = Math.max(2, height);
        x = Math.max(0, Math.min(x, pageDim.width - width));
        y = Math.max(0, Math.min(y, pageDim.height - height));
        const item = store.addRedactToDoc({
            x: round2(x), y: round2(y), width: round2(width), height: round2(height),
            color: redactSettings.color, page: doc.currentPage
        });
        selectedSigId = item.id;
        syncInspectorInputs(item);
        renderStageSignatures();
    }

    function setRedactColor(hex, { record = true } = {}) {
        hex = hex.toLowerCase();
        redactSettings.color = hex;
        const sel = getSelectedRedactItem();
        if (sel && sel.color !== hex) store.updateSignatureOnDoc(sel.id, { color: hex }, record);
        if (colorPicking && activeInkTool === "redact") setColorPicking(false, { quiet: true });
        syncRedactPanel();
        syncInkBanner();
    }

    function syncRedactPanel() {
        if (!redactControls.editor) return;
        const sel = getSelectedRedactItem();
        const show = !!sel || activeInkTool === "redact";
        redactControls.editor.classList.toggle("hidden", !show);
        if (redactControls.hint) redactControls.hint.classList.toggle("hidden", show);
        const n = store.state.signature.activeSignaturesOnDoc.filter(s => s.type === "redact").length;
        if (redactControls.count) {
            redactControls.count.textContent = n ? `${n} area${n === 1 ? "" : "s"} will be removed when you save` : "";
            redactControls.count.classList.toggle("hidden", !n);
        }
        if (!show) return;
        const color = sel ? sel.color : redactSettings.color;
        redactControls.swatch.style.background = color;
        redactControls.hex.textContent = color.toUpperCase();
        redactControls.pickBtn.classList.toggle("active", colorPicking && activeInkTool === "redact");
        const presets = ["#000000", "#ffffff", ...eraserRecents.filter(c => c !== "#000000")].slice(0, 7);
        redactControls.presets.innerHTML = presets.map(c =>
            `<button type="button" class="eraser-preset${c === color ? " active" : ""}" data-color="${c}" style="background:${c}" title="${c.toUpperCase()}"></button>`).join("");
    }

    const redactColorTarget = {
        label: "Redaction fill color",
        get anchor() { return redactControls.swatch; },
        value: () => (getSelectedRedactItem() || redactSettings).color,
        apply: (hex, type) => setRedactColor(hex, { record: type === "change" })
    };

    if (toolRedactBtn) toolRedactBtn.addEventListener("click", () =>
        setInkTool(activeInkTool === "redact" && !isPanModeActive ? null : "redact"));
    if (redactControls.pickBtn) redactControls.pickBtn.addEventListener("click", () => {
        // A selected box keeps its selection, so the picked color applies to it.
        setColorPicking(!(colorPicking && activeInkTool === "redact"), { tool: "redact" });
    });
    if (redactControls.swatch) redactControls.swatch.addEventListener("click", () => {
        if (colorPopoverTarget === redactColorTarget) closeColorPicker();
        else openColorPicker(redactColorTarget);
    });
    if (redactControls.presets) redactControls.presets.addEventListener("click", (e) => {
        const btn = e.target.closest(".eraser-preset");
        if (btn) setRedactColor(btn.dataset.color);
    });
    store.subscribe("signatures:doc_updated", syncRedactPanel);

    // --- Stage Canvas Zoom & Global Page Zoom Interception ---
    const zoomOutBtn = document.getElementById("zoomOutBtn");
    const zoomInBtn = document.getElementById("zoomInBtn");
    const zoomResetBtn = document.getElementById("zoomResetBtn");
    const zoomVal = document.getElementById("zoomVal");

    // Zooms so that the screen point (anchorX, anchorY) stays over the same spot on the page.
    // Defaults to the centre of the stage (toolbar buttons).
    function setStageZoom(newZoom, anchorX, anchorY) {
        const clamped = Math.max(0.3, Math.min(4.0, newZoom));
        if (pdfCanvasContainer && stageViewport) {
            if (anchorX === undefined) {
                const vp = stageViewport.getBoundingClientRect();
                anchorX = vp.left + vp.width / 2;
                anchorY = vp.top + vp.height / 2;
            }
            // With transform-origin 0 0, the untransformed layout origin is the current rect's
            // top-left minus the pan offset.
            const rect = pdfCanvasContainer.getBoundingClientRect();
            const originX = rect.left - panX;
            const originY = rect.top - panY;
            const ratio = clamped / zoomLevel;
            panX = (anchorX - originX) - (anchorX - originX - panX) * ratio;
            panY = (anchorY - originY) - (anchorY - originY - panY) * ratio;
        }
        zoomLevel = clamped;
        if (zoomVal) zoomVal.textContent = `${Math.round(zoomLevel * 100)}%`;
        applyStageTransform();
        renderStageSignatures();
    }

    function resetStageView() {
        panX = 0;
        panY = 0;
        zoomLevel = 1.0;
        if (zoomVal) zoomVal.textContent = "100%";
        applyStageTransform();
        renderStageSignatures();
    }

    if (zoomOutBtn) zoomOutBtn.addEventListener("click", () => setStageZoom(zoomLevel - 0.15));
    if (zoomInBtn) zoomInBtn.addEventListener("click", () => setStageZoom(zoomLevel + 0.15));
    if (zoomResetBtn) zoomResetBtn.addEventListener("click", resetStageView);

    // Zoom dropdown in the properties header.
    const zoomMenuBtn = document.getElementById("zoomMenuBtn");
    const zoomMenu = document.getElementById("zoomMenu");
    function setZoomMenuOpen(open) {
        if (!zoomMenu) return;
        zoomMenu.classList.toggle("hidden", !open);
        zoomMenuBtn.setAttribute("aria-expanded", String(open));
    }
    if (zoomMenuBtn && zoomMenu) {
        zoomMenuBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            setZoomMenuOpen(zoomMenu.classList.contains("hidden"));
        });
        zoomMenu.addEventListener("click", () => setZoomMenuOpen(false));
        window.addEventListener("mousedown", (e) => {
            if (!zoomMenu.contains(e.target) && !zoomMenuBtn.contains(e.target)) setZoomMenuOpen(false);
        });
    }

    // ⌘+ / ⌘− zoom the canvas (not the browser page); ⇧0 resets the view.
    window.addEventListener("keydown", (e) => {
        if (e.key === "Escape") setZoomMenuOpen(false);
        if (isTypingTarget(document.activeElement)) return;
        if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+")) {
            e.preventDefault();
            setStageZoom(zoomLevel + 0.15);
        } else if ((e.metaKey || e.ctrlKey) && (e.key === "-" || e.key === "_")) {
            e.preventDefault();
            setStageZoom(zoomLevel - 0.15);
        } else if (e.shiftKey && e.code === "Digit0" && !e.metaKey && !e.ctrlKey) {
            e.preventDefault();
            resetStageView();
        }
    });

    // Open a PDF from the empty canvas, or by dropping it anywhere on the canvas.
    const emptyOpenBtn = document.getElementById("emptyOpenBtn");
    if (emptyOpenBtn) emptyOpenBtn.addEventListener("click", () => pdfFileInput.click());
    if (stageViewport) {
        const isFileDrag = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
        stageViewport.addEventListener("dragover", (e) => {
            if (!isFileDrag(e)) return;
            e.preventDefault();
            stageViewport.classList.add("file-dragover");
        });
        stageViewport.addEventListener("dragleave", (e) => {
            if (!stageViewport.contains(e.relatedTarget)) stageViewport.classList.remove("file-dragover");
        });
        stageViewport.addEventListener("drop", (e) => {
            stageViewport.classList.remove("file-dragover");
            if (!isFileDrag(e)) return;
            e.preventDefault();
            e.stopPropagation();
            const file = Array.from(e.dataTransfer.files).find(isOpenableDocument);
            if (!file) {
                showStatus("Can't open that file type. Drop a PDF, Word, PowerPoint, Excel, text or image file.", "error");
                return;
            }
            if (store.state.currentMode === "merge") store.setMode("sign");
            handleFileUpload(file);
        }, true);
    }
    store.subscribe("document:loaded", resetStageView);

    // Global interception: Prevent browser page zooming, route pinch/ctrl-wheel to stage canvas zoom (Figma style)
    window.addEventListener("wheel", (e) => {
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const factor = Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01);
            const overStage = stageViewport && stageViewport.contains(e.target);
            if (overStage) {
                setStageZoom(zoomLevel * factor, e.clientX, e.clientY);
            } else {
                setStageZoom(zoomLevel * factor);
            }
        }
    }, { passive: false });

    // Safari/Mac gesture zoom prevention for whole page
    window.addEventListener("gesturestart", (e) => e.preventDefault());
    window.addEventListener("gesturechange", (e) => e.preventDefault());
    window.addEventListener("gestureend", (e) => e.preventDefault());



    // --- "Saved" card shown after a successful save ---
    const saveResult = {
        card: document.getElementById("saveResultCard"),
        title: document.getElementById("saveResultTitle"),
        name: document.getElementById("saveResultName"),
        size: document.getElementById("saveResultSize"),
        open: document.getElementById("saveResultOpen"),
        download: document.getElementById("saveResultDownload"),
        share: document.getElementById("saveResultShare"),
        close: document.getElementById("saveResultClose"),
        url: null,
        file: null,
        timer: null,
        hideTimer: null,
        hovered: false
    };
    const SAVE_RESULT_TITLES = {
        sign: "Signed PDF saved",
        merge: "Merged PDF saved",
        duplicate: "Pages duplicated",
        remove: "Pages removed",
        clone: "Copy saved"
    };

    function formatBytes(n) {
        if (n < 1024) return `${n} B`;
        if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
        return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    }

    function hideSaveResult() {
        if (!saveResult.card) return;
        clearTimeout(saveResult.timer);
        clearTimeout(saveResult.hideTimer);
        if (saveResult.card.classList.contains("hidden")) return;
        saveResult.card.classList.add("leaving");
        saveResult.hideTimer = setTimeout(() => {
            saveResult.card.classList.add("hidden");
            saveResult.card.classList.remove("leaving");
        }, 180);
    }

    function armSaveResultTimer() {
        clearTimeout(saveResult.timer);
        saveResult.timer = setTimeout(() => {
            if (saveResult.hovered || saveResult.card.contains(document.activeElement)) armSaveResultTimer();
            else hideSaveResult();
        }, 12000);
    }

    function showSaveResult({ blob, url, fileName, mode }) {
        if (!saveResult.card) return;
        showStatus(null);
        // The previous file's link stays valid until the next save replaces it.
        if (saveResult.url && saveResult.url !== url) URL.revokeObjectURL(saveResult.url);
        saveResult.url = url;
        const redacted = mode === "sign" && store.state.signature.activeSignaturesOnDoc.some(x => x.type === "redact");
        saveResult.title.textContent = redacted ? "Redacted PDF saved" : (SAVE_RESULT_TITLES[mode] || "PDF saved");
        saveResult.name.textContent = fileName;
        saveResult.name.title = fileName;
        saveResult.size.textContent = formatBytes(blob.size);
        saveResult.open.href = url;
        saveResult.download.href = url;
        saveResult.download.setAttribute("download", fileName);

        // Phones: the share sheet saves to Files / sends the PDF in one step.
        saveResult.file = null;
        try {
            const file = new File([blob], fileName, { type: "application/pdf" });
            if (navigator.canShare && navigator.canShare({ files: [file] })) saveResult.file = file;
        } catch (e) { /* File constructor unsupported */ }
        saveResult.share.classList.toggle("hidden", !saveResult.file);

        // A hide still fading out (e.g. from switching mode just before saving) must not
        // swallow this card once its timer fires.
        clearTimeout(saveResult.hideTimer);
        saveResult.card.classList.remove("hidden", "leaving");
        // Restart the entrance animation for back-to-back saves.
        saveResult.card.classList.remove("entering");
        void saveResult.card.offsetWidth;
        saveResult.card.classList.add("entering");
        armSaveResultTimer();
    }

    if (saveResult.card) {
        saveResult.close.addEventListener("click", hideSaveResult);
        saveResult.card.addEventListener("pointerenter", () => { saveResult.hovered = true; });
        saveResult.card.addEventListener("pointerleave", () => { saveResult.hovered = false; });
        saveResult.share.addEventListener("click", async () => {
            if (!saveResult.file) return;
            try {
                await navigator.share({ files: [saveResult.file], title: saveResult.file.name });
            } catch (e) { /* share sheet dismissed */ }
        });
        window.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && !saveResult.card.classList.contains("hidden")) hideSaveResult();
        });
        // A new document or mode makes the card stale.
        store.subscribe("document:reset", hideSaveResult);
        store.subscribe("mode:changed", hideSaveResult);
    }

    // --- Full Document Preview Screen Modal ---
    const openFullPreviewBtn = document.getElementById("openFullPreviewBtn");
    const pdfPreviewModal = document.getElementById("pdfPreviewModal");
    const closePreviewModalBtn = document.getElementById("closePreviewModalBtn");
    const closePreviewFooterBtn = document.getElementById("closePreviewFooterBtn");
    const previewSaveBtn = document.getElementById("previewSaveBtn");
    const previewSaveFooterBtn = document.getElementById("previewSaveFooterBtn");
    const previewPageCount = document.getElementById("previewPageCount");
    const previewSpinner = document.getElementById("previewSpinner");
    const previewPagesContainer = document.getElementById("previewPagesContainer");

    if (openFullPreviewBtn) {
        openFullPreviewBtn.addEventListener("click", () => {
            const doc = store.state.document;
            if (!doc.fileId && !doc.fileObj) {
                showStatus("Please upload a PDF document first.", "error");
                return;
            }

            pdfPreviewModal.classList.remove("hidden");
            previewSpinner.classList.remove("hidden");
            previewPagesContainer.classList.add("hidden");
            previewPagesContainer.innerHTML = "";

            const formData = new FormData();
            if (doc.fileId) formData.append("file_id", doc.fileId);
            if (doc.fileObj) formData.append("file", doc.fileObj);

            if (pdfPasswordInput.value) {
                formData.append("password", pdfPasswordInput.value);
            }

            const activeSigs = store.state.signature.activeSignaturesOnDoc;
            if (activeSigs && activeSigs.length > 0) {
                formData.append("signatures_json", JSON.stringify(buildOverlaysPayload(activeSigs)));
            }

            fetch("/api/preview-pdf", {
                method: "POST",
                body: formData
            })
            .then(res => res.json())
            .then(data => {
                if (data.error) {
                    alert("Preview error: " + data.error);
                    pdfPreviewModal.classList.add("hidden");
                    return;
                }

                previewSpinner.classList.add("hidden");
                previewPagesContainer.classList.remove("hidden");
                previewPageCount.textContent = `${data.total_pages} Pages`;

                data.page_previews.forEach((b64, idx) => {
                    const card = document.createElement("div");
                    card.className = "preview-page-card";
                    card.innerHTML = `
                        <img src="${b64}" alt="Page ${idx + 1}">
                        <div class="preview-page-badge">Page ${idx + 1} of ${data.total_pages}</div>
                    `;
                    previewPagesContainer.appendChild(card);
                });
            })
            .catch(err => {
                alert("Failed to load preview: " + err.message);
                pdfPreviewModal.classList.add("hidden");
            });
        });
    }

    if (closePreviewModalBtn) closePreviewModalBtn.addEventListener("click", () => pdfPreviewModal.classList.add("hidden"));
    if (closePreviewFooterBtn) closePreviewFooterBtn.addEventListener("click", () => pdfPreviewModal.classList.add("hidden"));

    const triggerSaveFromPreview = () => {
        pdfPreviewModal.classList.add("hidden");
        processActionBtn.click();
    };

    if (previewSaveBtn) previewSaveBtn.addEventListener("click", triggerSaveFromPreview);
    if (previewSaveFooterBtn) previewSaveFooterBtn.addEventListener("click", triggerSaveFromPreview);

    // Floating toast above the tool bar. Errors and info fade on their own; success messages
    // (which can carry a download link) stay until clicked away.
    let statusHideTimer = null;
    statusAlert.addEventListener("click", (e) => {
        if (!e.target.closest("a")) statusAlert.classList.add("hidden");
    });

    function showStatus(msg, type = "error", isHtml = false) {
        clearTimeout(statusHideTimer);
        if (!msg) {
            statusAlert.classList.add("hidden");
            return;
        }
        // Errors stay a little longer than confirmations ("Copied", ...).
        statusHideTimer = setTimeout(() => statusAlert.classList.add("hidden"), type === "success" ? 3500 : 6000);
        if (isHtml) {
            statusAlert.innerHTML = msg;
        } else {
            statusAlert.textContent = msg;
        }
        statusAlert.className = `status-alert ${type}`;
        statusAlert.classList.remove("hidden");
    }
});

