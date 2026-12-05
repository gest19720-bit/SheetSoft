// SheetSoft's first workspace preview runs in the browser.
// Projects and application records are saved in this browser, not sent to a server.
const STORAGE_KEY_PREFIX = "sheetsoft.workspace.preview.v1";
const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MAX_IMPORT_ROWS = 200;
const MAX_IMPORT_COLUMNS = 12;

const workspaceContent = document.querySelector(".workspace-content");
const toast = document.querySelector("#toast");
const recordDialog = document.querySelector("#record-dialog");
const recordForm = document.querySelector("#record-form");
const mobileMenuButton = document.querySelector(".mobile-menu-button");
const sidebar = document.querySelector("#sidebar");

let currentUser = null;
let workspace = { projects: [], activity: [] };
let selectedSource = "";
let selectedFile = null;
let importedSheet = null;
let currentProjectId = "";
let recordBeingEdited = "";
let toastTimer;

function loadWorkspace() {
  if (!currentUser) {
    return { projects: [], activity: [] };
  }

  try {
    const savedWorkspace = JSON.parse(localStorage.getItem(getWorkspaceStorageKey()));
    if (savedWorkspace && Array.isArray(savedWorkspace.projects)) {
      return savedWorkspace;
    }
  } catch (error) {
    console.warn("The saved workspace could not be read.", error);
  }

  return { projects: [], activity: [] };
}

function saveWorkspace() {
  if (!currentUser) {
    showToast("Sign in again before saving workspace changes.");
    return false;
  }

  try {
    localStorage.setItem(getWorkspaceStorageKey(), JSON.stringify(workspace));
    document.body.classList.remove("storage-error");
    return true;
  } catch (error) {
    showToast("This browser could not save your changes. Try removing a large project or clearing the workspace.");
    return false;
  }
}

function getWorkspaceStorageKey() {
  return `${STORAGE_KEY_PREFIX}.${currentUser.id}`;
}

function makeId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function cleanText(value) {
  return String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(function () {
    toast.classList.remove("is-visible");
  }, 3300);
}

function addActivity(action, projectName, projectId) {
  workspace.activity.unshift({
    id: makeId(),
    action: action,
    projectName: projectName,
    projectId: projectId,
    date: new Date().toISOString()
  });
  workspace.activity = workspace.activity.slice(0, 50);
}

function getProject(projectId) {
  return workspace.projects.find(function (project) {
    return project.id === projectId;
  });
}

function setView(viewName, updateAddress) {
  const panels = document.querySelectorAll("[data-panel]");
  panels.forEach(function (panel) {
    panel.classList.toggle("is-active", panel.dataset.panel === viewName);
  });

  document.querySelectorAll(".side-link[data-view]").forEach(function (link) {
    link.classList.toggle("is-current", link.dataset.view === viewName);
  });

  const labels = {
    overview: "Overview",
    applications: "My applications",
    activity: "Recent activity",
    settings: "Settings",
    create: "New application",
    builder: currentProjectName() || "Application builder",
    preview: "Application preview"
  };
  document.querySelector("#breadcrumb-current").textContent = labels[viewName] || "Overview";
  sidebar.classList.remove("is-open");
  mobileMenuButton.setAttribute("aria-expanded", "false");
  mobileMenuButton.setAttribute("aria-label", "Open navigation");

  if (updateAddress !== false) {
    const route = viewName === "builder" ? `#app/${currentProjectId}` : `#${viewName}`;
    try {
      history.replaceState({ view: viewName }, "", route);
    } catch (error) {
      // Local-file previews can have stricter history rules than hosted pages.
      window.location.hash = route;
    }
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

function currentProjectName() {
  const project = getProject(currentProjectId);
  return project ? project.name : "";
}

function openCreate(source) {
  selectedSource = "";
  selectedFile = null;
  importedSheet = null;
  document.querySelector("#create-form").reset();
  document.querySelector("#spreadsheet-file").value = "";
  document.querySelector("#upload-zone .upload-copy b").textContent = "Choose a spreadsheet to upload";
  document.querySelector("#upload-zone .upload-copy small").textContent = "Excel (.xlsx, .xls) or CSV · up to 2 MB";
  document.querySelector("#description-length").textContent = "0";
  clearFormErrors();
  selectSource(source || "");
  showCreateStep(1);
  setView("create");
}

function selectSource(source) {
  selectedSource = source;
  document.querySelectorAll("[data-source-choice]").forEach(function (choice) {
    const isSelected = choice.dataset.sourceChoice === source;
    choice.classList.toggle("is-selected", isSelected);
    choice.setAttribute("aria-pressed", String(isSelected));
  });
}

function showCreateStep(stepNumber) {
  document.querySelectorAll(".create-step").forEach(function (step) {
    step.classList.toggle("is-active", Number(step.dataset.step) === stepNumber);
  });
  document.querySelectorAll("[data-step-indicator]").forEach(function (indicator) {
    const number = Number(indicator.dataset.stepIndicator);
    indicator.classList.toggle("is-active", number === stepNumber);
    indicator.classList.toggle("is-complete", number < stepNumber);
  });

  const title = document.querySelector("#create-title-text");
  const description = document.querySelector("#create-description");
  const headings = {
    1: ["What are we starting with?", "Choose the starting point that feels right. You can add extra instructions in the next step."],
    2: ["Add a few details.", "Give your starter app a name and tell us what it should help you do."],
    3: ["Take a look at the plan.", "Review what your starter app will include before it is saved to your workspace."]
  };
  title.textContent = headings[stepNumber][0];
  description.textContent = headings[stepNumber][1];
  clearFormErrors();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function clearFormErrors() {
  document.querySelectorAll(".form-error").forEach(function (error) {
    error.textContent = "";
  });
}

function showFormError(stepNumber, message) {
  document.querySelector(`#step-${stepNumber}-error`).textContent = message;
}

function updateSourceFields() {
  const fileField = document.querySelector("#file-field");
  const needsFile = selectedSource === "spreadsheet" || selectedSource === "both";
  fileField.hidden = !needsFile;
  document.querySelector("#spreadsheet-file").required = needsFile;
}

function parseDelimitedText(text) {
  text = text.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  const delimiters = [",", "\t", ";"];
  const delimiter = delimiters.reduce(function (bestDelimiter, candidate) {
    return countOutsideQuotes(firstLine, candidate) > countOutsideQuotes(firstLine, bestDelimiter)
      ? candidate
      : bestDelimiter;
  }, ",");

  const rows = [];
  let currentRow = [];
  let currentValue = "";
  let insideQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    const nextCharacter = text[index + 1];

    if (character === '"' && insideQuotes && nextCharacter === '"') {
      currentValue += '"';
      index += 1;
    } else if (character === '"') {
      insideQuotes = !insideQuotes;
    } else if (character === delimiter && !insideQuotes) {
      currentRow.push(currentValue);
      currentValue = "";
    } else if ((character === "\n" || character === "\r") && !insideQuotes) {
      if (character === "\r" && nextCharacter === "\n") {
        index += 1;
      }
      currentRow.push(currentValue);
      rows.push(currentRow);
      currentRow = [];
      currentValue = "";
    } else {
      currentValue += character;
    }
  }

  currentRow.push(currentValue);
  rows.push(currentRow);
  return rows.filter(function (row) {
    return row.some(function (cell) { return cleanText(cell) !== ""; });
  });
}

function countOutsideQuotes(line, delimiter) {
  let count = 0;
  let insideQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '"' && line[index + 1] === '"' && insideQuotes) {
      index += 1;
    } else if (line[index] === '"') {
      insideQuotes = !insideQuotes;
    } else if (line[index] === delimiter && !insideQuotes) {
      count += 1;
    }
  }
  return count;
}

function makeUniqueHeaders(headerRow) {
  const seen = {};
  return headerRow.slice(0, MAX_IMPORT_COLUMNS).map(function (header, index) {
    let baseName = cleanText(header) || `Column ${index + 1}`;
    if (["__proto__", "constructor", "prototype"].includes(baseName.toLowerCase())) {
      baseName = `${baseName} field`;
    }
    const count = (seen[baseName] || 0) + 1;
    seen[baseName] = count;
    return count === 1 ? baseName : `${baseName} ${count}`;
  });
}

function tableRowsToImport(rows, sheetName) {
  if (!rows || rows.length === 0) {
    throw new Error("This spreadsheet does not contain any rows to use.");
  }

  const headers = makeUniqueHeaders(rows[0]);
  if (headers.length === 0) {
    throw new Error("Add column headings to the first row, then try this file again.");
  }

  const records = rows.slice(1, MAX_IMPORT_ROWS + 1).map(function (row) {
    const record = { _sheetsoftId: makeId() };
    headers.forEach(function (header, index) {
      record[header] = cleanText(row[index]);
    });
    return record;
  });

  return {
    columns: headers,
    records: records,
    sheetName: sheetName || "Sheet 1",
    totalRows: Math.max(0, rows.length - 1)
  };
}

async function readSpreadsheet(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  if (extension === "csv") {
    const text = await file.text();
    return tableRowsToImport(parseDelimitedText(text), file.name.replace(/\.csv$/i, ""));
  }

  if (extension === "xlsx" || extension === "xls") {
    if (!window.XLSX) {
      throw new Error("Excel support could not load. Check your internet connection or save this sheet as a CSV file.");
    }
    const fileBytes = await file.arrayBuffer();
    const workbook = window.XLSX.read(fileBytes, { type: "array", cellDates: false });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) {
      throw new Error("This workbook does not contain a worksheet.");
    }
    const rows = window.XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], {
      header: 1,
      defval: "",
      raw: false
    });
    return tableRowsToImport(rows, firstSheet);
  }

  throw new Error("Choose an Excel or CSV file to continue.");
}

async function handleSpreadsheet(file) {
  if (!file) return;
  const errorBox = document.querySelector("#step-two-error");
  errorBox.textContent = "";

  const extension = file.name.split(".").pop().toLowerCase();
  if (!["csv", "xlsx", "xls"].includes(extension)) {
    errorBox.textContent = "Choose an Excel (.xlsx, .xls) or CSV file.";
    return;
  }
  if (file.size > MAX_FILE_SIZE) {
    errorBox.textContent = "This file is larger than 2 MB. Choose a smaller file to continue.";
    return;
  }

  selectedFile = file;
  document.querySelector("#upload-zone .upload-copy b").textContent = file.name;
  document.querySelector("#upload-zone .upload-copy small").textContent = "Reading the first worksheet on this device…";

  try {
    importedSheet = await readSpreadsheet(file);
    const rowsToUse = Math.min(importedSheet.totalRows, MAX_IMPORT_ROWS);
    document.querySelector("#upload-zone .upload-copy small").textContent = `${importedSheet.columns.length} columns · ${rowsToUse} rows ready to preview`;
    if (rowsToUse < importedSheet.totalRows) {
      showToast(`The preview uses the first ${MAX_IMPORT_ROWS} data rows.`);
    }
  } catch (error) {
    selectedFile = null;
    importedSheet = null;
    document.querySelector("#upload-zone .upload-copy b").textContent = file.name;
    document.querySelector("#upload-zone .upload-copy small").textContent = "We could not read this spreadsheet.";
    errorBox.textContent = error.message;
  }
}

function buildProjectPlan() {
  const sourceHasData = importedSheet !== null;
  const fileName = selectedFile ? selectedFile.name : "";
  const defaultColumns = ["Name", "Details", "Status"];
  const columns = sourceHasData ? importedSheet.columns : defaultColumns;
  const records = sourceHasData ? importedSheet.records : [];
  const projectName = cleanText(document.querySelector("#application-name").value);
  const description = cleanText(document.querySelector("#application-description").value);

  return {
    id: makeId(),
    name: projectName,
    description: description || "A starter application you can shape around your work.",
    sourceType: selectedSource,
    fileName: fileName,
    sheetName: importedSheet ? importedSheet.sheetName : "",
    columns: columns,
    records: records,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: "Draft"
  };
}

function validateProjectDetails() {
  const name = cleanText(document.querySelector("#application-name").value);
  if (!name) {
    showFormError(2, "Give your application a name before continuing.");
    document.querySelector("#application-name").focus();
    return false;
  }
  if (name.length > 60) {
    showFormError(2, "Keep the application name under 60 characters.");
    return false;
  }
  const needsFile = selectedSource === "spreadsheet" || selectedSource === "both";
  if (needsFile && !importedSheet) {
    showFormError(2, "Choose a readable spreadsheet before continuing.");
    document.querySelector("#spreadsheet-file").focus();
    return false;
  }
  return true;
}

function showProjectReview(project) {
  document.querySelector("#review-app-name").textContent = project.name;
  document.querySelector("#review-app-description").textContent = project.description;
  document.querySelector("#review-project-icon").classList.toggle("idea-project-icon", project.sourceType === "idea");

  const features = [
    "A home page for your application",
    `${project.columns.length} editable data fields`,
    "A searchable table of records",
    "Add, edit, and remove records"
  ];
  if (project.fileName) features.push(`Starter data from ${project.fileName}`);
  if (project.sourceType === "idea" || project.sourceType === "both") features.push("A simple records list to get you started");
  if (features.length > 5) features.length = 5;

  document.querySelector("#review-features").innerHTML = features.map(function (feature) {
    return `<div class="review-feature"><i>✓</i><span>${escapeHtml(feature)}</span></div>`;
  }).join("");

  const preview = document.querySelector("#data-preview");
  preview.hidden = !project.fileName;
  if (project.fileName) {
    document.querySelector("#data-preview-note").textContent = `${project.sheetName} · first ${Math.min(project.records.length, 4)} data rows shown`;
    document.querySelector("#data-row-count").textContent = `${project.records.length} rows`;
    document.querySelector("#preview-table-head").innerHTML = `<tr>${project.columns.slice(0, 5).map(function (column) { return `<th>${escapeHtml(column)}</th>`; }).join("")}</tr>`;
    const previewRows = project.records.slice(0, 4);
    const rowsHtml = previewRows.map(function (record) {
      return `<tr>${project.columns.slice(0, 5).map(function (column) { return `<td>${escapeHtml(record[column]) || "<span class=\"blank-cell\">Empty</span>"}</td>`; }).join("")}</tr>`;
    }).join("");
    document.querySelector("#preview-table-body").innerHTML = rowsHtml || `<tr><td class="table-empty" colspan="${Math.min(project.columns.length, 5)}">This sheet has headings but no data rows yet.</td></tr>`;
  }
}

function createProject() {
  clearFormErrors();
  const project = buildProjectPlan();
  workspace.projects.unshift(project);
  addActivity("Created a starter app", project.name, project.id);
  if (!saveWorkspace()) {
    workspace.projects.shift();
    workspace.activity.shift();
    return;
  }
  currentProjectId = project.id;
  renderWorkspace();
  openBuilder(project.id);
  showToast("Your starter app is ready in this browser.");
}

function projectSourceLabel(project) {
  if (project.sourceType === "both") return "Spreadsheet + idea";
  if (project.sourceType === "spreadsheet") return "Spreadsheet app";
  return "Idea app";
}

function relativeDate(dateString) {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "Recently";
  const difference = Date.now() - date.getTime();
  const minutes = Math.floor(difference / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function projectCard(project) {
  const iconClass = project.sourceType === "idea" ? "idea-project-icon" : "";
  const summary = project.description || "A starter app you can shape around your work.";
  const tags = [projectSourceLabel(project), `${(project.records || []).length} records`];
  if (project.fileName) tags.push(project.sheetName || "Imported data");

  return `<article class="project-card" data-project-card="${escapeHtml(project.id)}">
    <button class="project-card-main" type="button" data-open-project="${escapeHtml(project.id)}">
      <div class="project-card-top"><span class="project-icon ${iconClass}"><i></i><i></i><i></i><i></i></span><span class="project-card-name"><b>${escapeHtml(project.name)}</b><small>${escapeHtml(projectSourceLabel(project))}</small></span></div>
      <p class="project-card-description">${escapeHtml(summary)}</p><span class="project-card-tags">${tags.map(function (tag) { return `<span class="project-tag">${escapeHtml(tag)}</span>`; }).join("")}</span>
    </button>
    <div class="project-card-footer"><span>Updated ${escapeHtml(relativeDate(project.updatedAt))}</span><span>${escapeHtml(project.status || "Draft")}</span></div>
    <details class="project-menu"><summary aria-label="More options for ${escapeHtml(project.name)}">···</summary><div class="project-menu-popover"><button type="button" data-project-action="rename" data-project-id="${escapeHtml(project.id)}">Rename</button><button type="button" data-project-action="duplicate" data-project-id="${escapeHtml(project.id)}">Duplicate</button><button type="button" data-project-action="delete" data-project-id="${escapeHtml(project.id)}">Delete</button></div></details>
  </article>`;
}

function renderProjectLists() {
  const projects = workspace.projects;
  document.querySelector("#application-count").textContent = String(projects.length);
  document.querySelector("#recent-projects").innerHTML = projects.slice(0, 3).map(projectCard).join("");
  const hasProjects = projects.length > 0;
  document.querySelector("#empty-projects").classList.toggle("is-visible", !hasProjects);
  document.querySelector("#recent-projects").hidden = !hasProjects;

  renderAllProjects();
  renderActivity();
}

function renderAllProjects() {
  const searchText = (document.querySelector("#project-search")?.value || "").toLowerCase().trim();
  const sourceFilter = document.querySelector("#project-filter")?.value || "all";
  const filtered = workspace.projects.filter(function (project) {
    const matchesText = `${project.name} ${project.description} ${project.fileName}`.toLowerCase().includes(searchText);
    const matchesSource = sourceFilter === "all" || project.sourceType === sourceFilter || (sourceFilter === "spreadsheet" && project.sourceType === "both");
    return matchesText && matchesSource;
  });

  document.querySelector("#all-projects").innerHTML = filtered.map(projectCard).join("");
  document.querySelector("#all-projects").hidden = filtered.length === 0;
  const showEmpty = workspace.projects.length === 0;
  const noMatches = workspace.projects.length > 0 && filtered.length === 0;
  document.querySelector("#empty-all-projects").classList.toggle("is-visible", showEmpty || noMatches);
  document.querySelector("#empty-all-projects h3").textContent = noMatches ? "No applications match that search." : "No applications yet.";
  document.querySelector("#empty-all-projects p").textContent = noMatches ? "Try a different name or filter." : "Your next useful tool might start with one small idea.";
  document.querySelector("#empty-all-projects button").hidden = noMatches;
}

function renderActivity() {
  const activity = workspace.activity || [];
  const list = document.querySelector("#activity-list");
  list.innerHTML = activity.map(function (item) {
    return `<article class="activity-item"><span class="activity-mark">✳</span><div><b>${escapeHtml(item.action)} · ${escapeHtml(item.projectName)}</b><p>Saved in your browser workspace</p></div><time datetime="${escapeHtml(item.date)}">${escapeHtml(relativeDate(item.date))}</time></article>`;
  }).join("");
  list.hidden = activity.length === 0;
  document.querySelector("#empty-activity").classList.toggle("is-visible", activity.length === 0);
}

function renderWorkspace() {
  renderProjectLists();
}

function openBuilder(projectId) {
  const project = getProject(projectId);
  if (!project) return;
  currentProjectId = project.id;
  document.querySelector("#builder-app-name").textContent = project.name;
  document.querySelector("#builder-app-status").textContent = `${projectSourceLabel(project)} · Saved in this browser`;
  document.querySelector("#builder-description").textContent = project.description;
  document.querySelector("#builder-project-icon").classList.toggle("idea-project-icon", project.sourceType === "idea");
  document.querySelector("#builder-record-count").textContent = String(project.records.length);
  renderApplication(project);
  renderApplicationDetails(project);
  showBuilderTab("overview");
  setView("builder");
}

function showBuilderTab(tabName) {
  document.querySelectorAll("[data-builder-tab]").forEach(function (button) {
    button.classList.toggle("is-active", button.dataset.builderTab === tabName);
  });
  document.querySelectorAll("[data-builder-panel]").forEach(function (panel) {
    panel.classList.toggle("is-active", panel.dataset.builderPanel === tabName);
  });
}

function renderMetricCards(project, elementId, publicStyle) {
  const metrics = [
    { label: "Records", value: project.records.length, foot: "In your application" },
    { label: "Data fields", value: project.columns.length, foot: project.fileName ? "From your spreadsheet" : "Ready for your records" },
    { label: "Application status", value: "Draft", foot: "Private local preview" }
  ];
  document.querySelector(`#${elementId}`).innerHTML = metrics.map(function (metric) {
    return `<div class="runtime-metric"><span>${escapeHtml(metric.label)}</span><b>${escapeHtml(metric.value)}</b><small>${escapeHtml(metric.foot)}</small></div>`;
  }).join("");
}

function visibleColumns(project) {
  const columns = project.columns || ["Name", "Details", "Status"];
  return columns.slice(0, 6);
}

function makeTableHead(project, includeActions) {
  const headerCells = visibleColumns(project).map(function (column) {
    return `<th>${escapeHtml(column)}</th>`;
  });
  if (includeActions) headerCells.push('<th class="action-heading"><span class="visually-hidden">Record actions</span></th>');
  return `<tr>${headerCells.join("")}</tr>`;
}

function makeTableBody(project, searchValue, canEdit) {
  const searchText = (searchValue || "").toLowerCase().trim();
  const matches = project.records.filter(function (record) {
    return visibleColumns(project).some(function (column) {
      return String(record[column] || "").toLowerCase().includes(searchText);
    });
  });

  if (matches.length === 0) {
    const message = project.records.length === 0 ? "No records yet. Add your first record to get started." : "No records match this search.";
    return { rows: `<tr><td class="table-empty" colspan="${visibleColumns(project).length + (canEdit ? 1 : 0)}">${escapeHtml(message)}</td></tr>`, count: 0, total: project.records.length };
  }

  const rows = matches.map(function (record) {
    const cells = visibleColumns(project).map(function (column) {
      return `<td title="${escapeHtml(record[column])}">${escapeHtml(record[column]) || '<span class="blank-cell">—</span>'}</td>`;
    });
    if (canEdit) {
      const recordId = escapeHtml(record._sheetsoftId || "");
      cells.push(`<td><span class="row-actions"><button class="table-action" type="button" data-record-action="edit" data-record-id="${recordId}">Edit</button><button class="table-action delete-action" type="button" data-record-action="delete" data-record-id="${recordId}">Delete</button></span></td>`);
    }
    return `<tr>${cells.join("")}</tr>`;
  });

  return { rows: rows.join(""), count: matches.length, total: project.records.length };
}

function renderTable(project, headId, bodyId, footId, searchValue, canEdit) {
  const tableResult = makeTableBody(project, searchValue, canEdit);
  document.querySelector(`#${headId}`).innerHTML = makeTableHead(project, canEdit);
  document.querySelector(`#${bodyId}`).innerHTML = tableResult.rows;
  document.querySelector(`#${footId}`).textContent = tableResult.count === tableResult.total
    ? `Showing ${tableResult.total} record${tableResult.total === 1 ? "" : "s"}`
    : `Showing ${tableResult.count} of ${tableResult.total} records`;
}

function renderApplication(project) {
  renderMetricCards(project, "runtime-summary");
  renderMetricCards(project, "public-runtime-summary");
  renderTable(project, "runtime-table-head", "runtime-table-body", "runtime-table-foot", "", true);
  renderTable(project, "data-table-head", "data-table-body", "data-table-foot", document.querySelector("#record-search").value, true);
  renderTable(project, "public-table-head", "public-table-body", "public-table-foot", document.querySelector("#public-record-search").value, true);
  document.querySelector("#data-table-title").textContent = project.fileName ? project.sheetName : "Records";
  document.querySelector("#public-table-title").textContent = project.fileName ? project.sheetName : "Records";
  document.querySelector("#public-app-brand b").textContent = project.name;
  document.querySelector("#public-app-title").textContent = project.name;
  document.querySelector("#public-app-description").textContent = project.description;
}

function renderApplicationDetails(project) {
  const rows = [
    ["Name", project.name],
    ["Description", project.description],
    ["Created", new Date(project.createdAt).toLocaleString()],
    ["Starting point", projectSourceLabel(project)],
    ["Source file", project.fileName || "No file uploaded"],
    ["Worksheet", project.sheetName || "—"],
    ["Data fields", project.columns.join(", ")],
    ["Data location", "This browser only"],
    ["Publishing", "Not connected in this preview"]
  ];
  document.querySelector("#application-details").innerHTML = rows.map(function (row) {
    return `<dl class="details-row"><dt>${escapeHtml(row[0])}</dt><dd>${escapeHtml(row[1])}</dd></dl>`;
  }).join("");
}

function openRecordDialog(recordId) {
  const project = getProject(currentProjectId);
  if (!project) return;
  recordBeingEdited = recordId || "";
  const record = recordBeingEdited
    ? project.records.find(function (item) { return item._sheetsoftId === recordBeingEdited; })
    : null;
  document.querySelector("#record-dialog-title").textContent = record ? "Edit record" : "Add a record";
  document.querySelector("#record-form-error").textContent = "";
  document.querySelector("#record-fields").innerHTML = project.columns.map(function (column, index) {
    const fieldValue = record ? record[column] : "";
    const required = index === 0 ? "required" : "";
    return `<div class="record-field"><label for="record-field-${index}">${escapeHtml(column)}${index === 0 ? " · required" : ""}</label><input class="text-input" id="record-field-${index}" name="record-field-${index}" data-column="${escapeHtml(column)}" type="text" maxlength="300" value="${escapeHtml(fieldValue)}" ${required}></div>`;
  }).join("");
  recordDialog.showModal();
  document.querySelector("#record-fields input")?.focus();
}

function saveRecord(event) {
  event.preventDefault();
  const project = getProject(currentProjectId);
  if (!project) return;
  const fields = Array.from(document.querySelectorAll("#record-fields input"));
  const firstValue = cleanText(fields[0]?.value);
  if (!firstValue) {
    document.querySelector("#record-form-error").textContent = "Add a value to the first field before saving.";
    fields[0]?.focus();
    return;
  }

  const record = { _sheetsoftId: recordBeingEdited || makeId() };
  fields.forEach(function (field) {
    record[field.dataset.column] = cleanText(field.value);
  });

  if (recordBeingEdited) {
    const recordIndex = project.records.findIndex(function (item) { return item._sheetsoftId === recordBeingEdited; });
    if (recordIndex !== -1) project.records[recordIndex] = record;
  } else {
    project.records.unshift(record);
  }

  project.updatedAt = new Date().toISOString();
  addActivity(recordBeingEdited ? "Updated a record in" : "Added a record to", project.name, project.id);
  if (!saveWorkspace()) return;
  recordDialog.close();
  renderWorkspace();
  refreshCurrentProject();
  showToast(recordBeingEdited ? "Record updated." : "Record added.");
}

function deleteRecord(recordId) {
  const project = getProject(currentProjectId);
  if (!project) return;
  const record = project.records.find(function (item) { return item._sheetsoftId === recordId; });
  if (!record) return;
  if (!window.confirm("Delete this record from your starter app?")) return;
  project.records = project.records.filter(function (item) { return item._sheetsoftId !== recordId; });
  project.updatedAt = new Date().toISOString();
  addActivity("Removed a record from", project.name, project.id);
  if (!saveWorkspace()) return;
  renderWorkspace();
  refreshCurrentProject();
  showToast("Record deleted.");
}

function refreshCurrentProject() {
  const project = getProject(currentProjectId);
  if (!project) return;
  document.querySelector("#builder-record-count").textContent = String(project.records.length);
  renderApplication(project);
  renderApplicationDetails(project);
}

function handleProjectAction(action, projectId) {
  const project = getProject(projectId);
  if (!project) return;

  if (action === "rename") {
    const newName = window.prompt("Enter a name for this application:", project.name);
    if (newName === null) return;
    const cleanedName = cleanText(newName);
    if (!cleanedName) {
      showToast("Application names cannot be empty.");
      return;
    }
    project.name = cleanedName.slice(0, 60);
    project.updatedAt = new Date().toISOString();
    addActivity("Renamed", project.name, project.id);
    saveWorkspace();
    renderWorkspace();
    if (currentProjectId === project.id) openBuilder(project.id);
    showToast("Application renamed.");
  }

  if (action === "duplicate") {
    const copy = JSON.parse(JSON.stringify(project));
    copy.id = makeId();
    copy.name = `${project.name} copy`;
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = new Date().toISOString();
    copy.records = copy.records.map(function (record) { return { ...record, _sheetsoftId: makeId() }; });
    workspace.projects.unshift(copy);
    addActivity("Duplicated", copy.name, copy.id);
    if (!saveWorkspace()) return;
    renderWorkspace();
    showToast("A copy of your application was created.");
  }

  if (action === "delete") {
    if (!window.confirm(`Delete “${project.name}” and its records from this browser?`)) return;
    workspace.projects = workspace.projects.filter(function (item) { return item.id !== projectId; });
    workspace.activity = workspace.activity.filter(function (item) { return item.projectId !== projectId; });
    if (!saveWorkspace()) return;
    renderWorkspace();
    if (currentProjectId === projectId) {
      currentProjectId = "";
      setView("applications");
    }
    showToast("Application deleted from this browser.");
  }
}

function readRoute() {
  const route = window.location.hash.replace(/^#/, "");
  if (route.startsWith("app/")) {
    const projectId = route.slice(4);
    if (getProject(projectId)) {
      openBuilder(projectId);
      return;
    }
  }
  if (["overview", "applications", "activity", "settings", "create", "preview"].includes(route)) {
    setView(route, false);
  } else {
    setView("overview", false);
  }
}

function closeProjectMenus(except) {
  document.querySelectorAll(".project-menu[open]").forEach(function (menu) {
    if (menu !== except) menu.removeAttribute("open");
  });
}

// Workspace navigation
workspaceContent.addEventListener("click", function (event) {
  const createButton = event.target.closest("[data-action='create']");
  if (createButton) {
    openCreate(createButton.dataset.source || "");
    return;
  }

  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    event.preventDefault();
    setView(viewButton.dataset.view);
    return;
  }

  const openButton = event.target.closest("[data-open-project]");
  if (openButton) {
    openBuilder(openButton.dataset.openProject);
    return;
  }

  const projectActionButton = event.target.closest("[data-project-action]");
  if (projectActionButton) {
    const menu = projectActionButton.closest("details");
    closeProjectMenus();
    handleProjectAction(projectActionButton.dataset.projectAction, projectActionButton.dataset.projectId);
    menu?.removeAttribute("open");
    return;
  }

  const builderTabButton = event.target.closest("[data-builder-tab]");
  if (builderTabButton) {
    showBuilderTab(builderTabButton.dataset.builderTab);
    return;
  }

  if (event.target.closest("#builder-data-button")) {
    showBuilderTab("data");
    return;
  }

  if (event.target.closest("#builder-preview-button")) {
    openPublicPreview();
    return;
  }

  if (event.target.closest("#rename-project-button")) {
    handleProjectAction("rename", currentProjectId);
    return;
  }

  if (event.target.closest("#delete-project-button")) {
    handleProjectAction("delete", currentProjectId);
  }
});

document.querySelector(".side-nav").addEventListener("click", function (event) {
  const viewLink = event.target.closest("[data-view]");
  if (!viewLink) return;
  event.preventDefault();
  setView(viewLink.dataset.view);
});

document.querySelector(".sidebar").addEventListener("click", function (event) {
  const createButton = event.target.closest("[data-action='create']");
  if (createButton) openCreate();
  const settingsButton = event.target.closest("[data-view='settings']");
  if (settingsButton) setView("settings");
});

document.addEventListener("click", function (event) {
  if (!event.target.closest(".project-menu")) closeProjectMenus();
  const recordAction = event.target.closest("[data-record-action]");
  if (recordAction) {
    if (recordAction.dataset.recordAction === "edit") openRecordDialog(recordAction.dataset.recordId);
    if (recordAction.dataset.recordAction === "delete") deleteRecord(recordAction.dataset.recordId);
  }
  if (event.target.closest("[data-add-record]") || event.target.closest("#add-record-button")) {
    openRecordDialog("");
  }
  if (event.target.closest("[data-close-dialog]")) recordDialog.close();
});

mobileMenuButton.addEventListener("click", function () {
  const isOpen = mobileMenuButton.getAttribute("aria-expanded") === "true";
  mobileMenuButton.setAttribute("aria-expanded", String(!isOpen));
  mobileMenuButton.setAttribute("aria-label", isOpen ? "Open navigation" : "Close navigation");
  sidebar.classList.toggle("is-open", !isOpen);
});

document.querySelector(".notice-close").addEventListener("click", function () {
  document.querySelector(".notice-bar").remove();
});

document.querySelectorAll("[data-source-choice]").forEach(function (button) {
  button.addEventListener("click", function () {
    selectSource(button.dataset.sourceChoice);
  });
});

document.querySelectorAll("[data-back-step]").forEach(function (button) {
  button.addEventListener("click", function () {
    showCreateStep(Number(button.dataset.backStep));
  });
});

document.querySelector("#continue-step-one").addEventListener("click", function () {
  if (!selectedSource) {
    showFormError(1, "Choose a starting point to continue.");
    return;
  }
  updateSourceFields();
  showCreateStep(2);
  document.querySelector("#application-name").focus();
});

document.querySelector("#continue-step-two").addEventListener("click", function () {
  if (!validateProjectDetails()) return;
  const project = buildProjectPlan();
  showProjectReview(project);
  showCreateStep(3);
});

document.querySelector("#create-project-button").addEventListener("click", createProject);

document.querySelector("#spreadsheet-file").addEventListener("change", function (event) {
  handleSpreadsheet(event.target.files[0]);
});

const uploadZone = document.querySelector("#upload-zone");
uploadZone.addEventListener("dragover", function (event) {
  event.preventDefault();
  uploadZone.classList.add("is-dragging");
});
uploadZone.addEventListener("dragleave", function () {
  uploadZone.classList.remove("is-dragging");
});
uploadZone.addEventListener("drop", function (event) {
  event.preventDefault();
  uploadZone.classList.remove("is-dragging");
  const file = event.dataTransfer.files[0];
  if (file) {
    document.querySelector("#spreadsheet-file").files = event.dataTransfer.files;
    handleSpreadsheet(file);
  }
});

document.querySelector("#application-description").addEventListener("input", function (event) {
  document.querySelector("#description-length").textContent = String(event.target.value.length);
});

document.querySelector("#project-search").addEventListener("input", renderAllProjects);
document.querySelector("#project-filter").addEventListener("change", renderAllProjects);
document.querySelector("#record-search").addEventListener("input", function () {
  const project = getProject(currentProjectId);
  if (project) renderTable(project, "data-table-head", "data-table-body", "data-table-foot", this.value, true);
});
document.querySelector("#public-record-search").addEventListener("input", function () {
  const project = getProject(currentProjectId);
  if (project) renderTable(project, "public-table-head", "public-table-body", "public-table-foot", this.value, true);
});

recordForm.addEventListener("submit", saveRecord);
recordDialog.addEventListener("click", function (event) {
  if (event.target === recordDialog) recordDialog.close();
});

document.querySelector("#clear-workspace").addEventListener("click", function () {
  if (!window.confirm("Delete every SheetSoft project saved in this browser? This cannot be undone.")) return;
  workspace = { projects: [], activity: [] };
  currentProjectId = "";
  saveWorkspace();
  renderWorkspace();
  setView("overview");
  showToast("This browser workspace has been cleared.");
});

function openPublicPreview() {
  const project = getProject(currentProjectId);
  if (!project) return;
  renderApplication(project);
  setView("preview");
}

window.addEventListener("hashchange", function () {
  readRoute();
});

let workspaceIsReady = false;

async function startWorkspace() {
  const supabaseClient = window.sheetSoftSupabase;

  if (!supabaseClient) {
    window.location.replace("login.html?setup=unavailable&next=app.html");
    return;
  }

  let sessionResult;
  try {
    sessionResult = await supabaseClient.auth.getSession();
  } catch (error) {
    window.location.replace("login.html?setup=connection&next=app.html");
    return;
  }

  if (sessionResult.error || !sessionResult.data.session) {
    window.location.replace("login.html?next=app.html");
    return;
  }

  currentUser = sessionResult.data.session.user;
  workspace = loadWorkspace();

  const fullName = currentUser.user_metadata?.full_name || "";
  const accountName = fullName || currentUser.email?.split("@")[0] || "SheetSoft account";
  document.querySelector("#account-name").textContent = accountName;
  document.querySelector("#account-email").textContent = currentUser.email || "Signed in";
  document.querySelector("#account-initial").textContent = accountName.charAt(0).toUpperCase();
  document.querySelector(".local-indicator").innerHTML = "<i></i> Signed in · saved in this browser";

  supabaseClient.auth.onAuthStateChange(function (event, session) {
    if (workspaceIsReady && event === "SIGNED_OUT") {
      window.location.replace("login.html");
      return;
    }
    if (workspaceIsReady && session && session.user.id !== currentUser.id) {
      window.location.reload();
    }
  });

  document.querySelector("#sign-out-button").addEventListener("click", async function (event) {
    const button = event.currentTarget;
    button.disabled = true;
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      button.disabled = false;
      showToast("We could not sign you out. Check your connection and try again.");
    }
  });

  renderWorkspace();
  readRoute();
  workspaceIsReady = true;
  document.body.classList.remove("auth-loading");
}

startWorkspace();
