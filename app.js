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
let pendingProjectPlan = null;
let currentProjectId = "";
let currentPublicPage = "overview";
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
  pendingProjectPlan = null;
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

  const blankCells = records.reduce(function (total, record) {
    return total + headers.filter(function (header) { return record[header] === ""; }).length;
  }, 0);
  const firstColumnValues = records.map(function (record) { return record[headers[0]]; }).filter(Boolean);
  const uniqueFirstColumnValues = new Set(firstColumnValues);
  const repeatedFirstColumnValues = firstColumnValues.length - uniqueFirstColumnValues.size;

  return {
    columns: headers,
    records: records,
    sheetName: sheetName || "Sheet 1",
    totalRows: Math.max(0, rows.length - 1),
    blankCells: blankCells,
    repeatedFirstColumnValues: repeatedFirstColumnValues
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

function inferEntityName(name, description, columns) {
  const sourceText = `${name} ${description} ${columns.join(" ")}`.toLowerCase();
  const entityTypes = [
    { words: ["inventory", "product", "sku", "stock"], singular: "Product", plural: "Products" },
    { words: ["customer", "client", "crm", "contact"], singular: "Customer", plural: "Customers" },
    { words: ["student", "school", "classroom", "attendance"], singular: "Student", plural: "Students" },
    { words: ["order", "purchase", "shipment"], singular: "Order", plural: "Orders" },
    { words: ["task", "todo", "project", "deadline"], singular: "Task", plural: "Tasks" },
    { words: ["member", "membership", "donation"], singular: "Member", plural: "Members" },
    { words: ["employee", "staff", "team"], singular: "Team member", plural: "Team members" },
    { words: ["event", "booking", "registration"], singular: "Event", plural: "Events" },
    { words: ["book", "reading", "author"], singular: "Book", plural: "Books" }
  ];

  const match = entityTypes.find(function (entityType) {
    return entityType.words.some(function (word) { return sourceText.includes(word); });
  });
  return match || { singular: "Record", plural: "Records" };
}

function inferFieldType(column, records) {
  const label = column.toLowerCase();
  const values = records.map(function (record) { return cleanText(record[column]); }).filter(Boolean);
  const uniqueValues = Array.from(new Set(values));

  if (label.includes("email") || label.includes("e-mail")) return { type: "email", options: [] };
  if (label.includes("website") || label.includes("url")) return { type: "url", options: [] };
  if (label.includes("phone") || label.includes("mobile")) return { type: "tel", options: [] };
  if (label.includes("date") || label.endsWith(" at") || label.includes("deadline")) {
    return { type: "date", options: [] };
  }

  const isDateValue = values.length > 0 && values.some(function (value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(value);
  });
  if (isDateValue) return { type: "date", options: [] };

  const isChoiceField = ["status", "category", "type", "priority", "stage", "department", "role"].some(function (word) {
    return label.includes(word);
  });
  if (isChoiceField && uniqueValues.length > 1 && uniqueValues.length <= 12) {
    return { type: "choice", options: uniqueValues };
  }

  const numericValues = values.filter(function (value) {
    const normalized = value.replace(/,/g, "");
    return normalized !== "" && !Number.isNaN(Number(normalized));
  });
  const looksNumeric = /amount|price|cost|revenue|total|quantity|count|stock|balance|score|hours|rate|number|budget|fee/i.test(column);
  if (values.length > 0 && (looksNumeric || numericValues.length / values.length >= 0.65)) {
    return { type: "number", options: [] };
  }

  if (uniqueValues.length > 1 && uniqueValues.length <= 8 && values.length >= 3) {
    return { type: "choice", options: uniqueValues };
  }
  return { type: "text", options: [] };
}

function makeAppDefinition(name, description, columns, records) {
  const entity = inferEntityName(name, description, columns);
  const fields = columns.map(function (column, index) {
    const inferredField = inferFieldType(column, records);
    return {
      name: column,
      type: inferredField.type,
      options: inferredField.options,
      required: index === 0
    };
  });

  return {
    version: 1,
    entityName: entity.singular,
    recordName: entity.plural,
    suggestionSource: "Column names and sample values",
    fields: fields,
    pages: [
      { id: "overview", name: "Overview", enabled: true, required: false },
      { id: "records", name: entity.plural, enabled: true, required: true },
      { id: "insights", name: "Insights", enabled: true, required: false }
    ]
  };
}

function ensureAppDefinition(project) {
  if (!project.appDefinition) {
    project.appDefinition = makeAppDefinition(project.name, project.description, project.columns || [], project.records || []);
  }
  return project.appDefinition;
}

function buildProjectPlan() {
  const sourceHasData = importedSheet !== null;
  const fileName = selectedFile ? selectedFile.name : "";
  const defaultColumns = ["Name", "Details", "Status"];
  const columns = sourceHasData ? importedSheet.columns : defaultColumns;
  const records = sourceHasData ? importedSheet.records : [];
  const projectName = cleanText(document.querySelector("#application-name").value);
  const description = cleanText(document.querySelector("#application-description").value);

  const project = {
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

  project.appDefinition = makeAppDefinition(project.name, project.description, project.columns, project.records);
  project.importSummary = importedSheet ? {
    totalRows: importedSheet.totalRows,
    rowsUsed: importedSheet.records.length,
    blankCells: importedSheet.blankCells,
    repeatedFirstColumnValues: importedSheet.repeatedFirstColumnValues
  } : null;
  return project;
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
  const appDefinition = ensureAppDefinition(project);
  const pageDescriptions = {
    overview: "A dashboard with live counts and a clear starting point.",
    records: `Search, filter, add, and edit ${appDefinition.recordName.toLowerCase()}.`,
    insights: "Summaries based only on the data in your app."
  };

  document.querySelector("#review-features").innerHTML = appDefinition.pages.map(function (page) {
    const checked = page.enabled ? "checked" : "";
    const required = page.required ? "disabled checked" : "";
    const requiredLabel = page.required ? '<span class="required-page-tag">Required</span>' : "";
    return `<label class="suggested-page-choice"><input type="checkbox" data-page-choice="${escapeHtml(page.id)}" ${page.required ? required : checked}><span><b>${escapeHtml(page.name)}${requiredLabel}</b><small>${escapeHtml(pageDescriptions[page.id] || "A useful page for your application.")}</small></span></label>`;
  }).join("");

  const preview = document.querySelector("#data-preview");
  preview.hidden = !project.fileName;
  const qualityNote = document.querySelector("#review-data-quality");
  if (project.importSummary) {
    const imported = project.importSummary;
    const rowText = `${imported.rowsUsed} of ${imported.totalRows} data rows included in this local starter app`;
    const blankText = `${imported.blankCells} blank cells in the included rows`;
    const repeatedText = `${imported.repeatedFirstColumnValues} repeated values in “${project.columns[0]}”`;
    const limitedText = imported.totalRows > imported.rowsUsed ? ` · preview limit is ${MAX_IMPORT_ROWS} rows` : "";
    qualityNote.textContent = `Data check: ${rowText} · ${blankText} · ${repeatedText}${limitedText}. Repeated values may be valid; review them before relying on this data.`;
  } else {
    qualityNote.textContent = "Data check: this app starts with empty records. Add records to create live summaries and insights.";
  }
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
  const project = pendingProjectPlan || buildProjectPlan();
  const selectedPageIds = Array.from(document.querySelectorAll("[data-page-choice]:checked")).map(function (input) {
    return input.dataset.pageChoice;
  });
  project.appDefinition.pages.forEach(function (page) {
    page.enabled = page.required || selectedPageIds.includes(page.id);
  });
  workspace.projects.unshift(project);
  addActivity("Created a starter app", project.name, project.id);
  if (!saveWorkspace()) {
    workspace.projects.shift();
    workspace.activity.shift();
    return;
  }
  currentProjectId = project.id;
  pendingProjectPlan = null;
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
  currentPublicPage = "overview";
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

function getFieldDefinition(project, column) {
  const appDefinition = ensureAppDefinition(project);
  return appDefinition.fields.find(function (field) { return field.name === column; }) || { name: column, type: "text", options: [] };
}

function parseNumber(value) {
  const cleanedValue = String(value ?? "").replace(/[,$£€¥%\s]/g, "");
  if (!cleanedValue || Number.isNaN(Number(cleanedValue))) return null;
  return Number(cleanedValue);
}

function getDataProfile(project) {
  const definition = ensureAppDefinition(project);
  const records = project.records || [];
  const fields = definition.fields || [];
  const numberFields = fields.filter(function (field) { return field.type === "number"; });
  const choiceFields = fields.filter(function (field) { return field.type === "choice"; });
  const firstField = fields[0];
  const totalCells = records.length * fields.length;
  let missingCells = 0;

  records.forEach(function (record) {
    fields.forEach(function (field) {
      if (!cleanText(record[field.name])) missingCells += 1;
    });
  });

  const numericTotals = numberFields.map(function (field) {
    const values = records.map(function (record) { return parseNumber(record[field.name]); }).filter(function (value) {
      return value !== null;
    });
    return {
      field: field,
      total: values.reduce(function (sum, value) { return sum + value; }, 0),
      count: values.length
    };
  }).filter(function (summary) { return summary.count > 0; });

  const categoryField = choiceFields.find(function (field) {
    return records.some(function (record) { return cleanText(record[field.name]) !== ""; });
  }) || fields.find(function (field) {
    if (field.type !== "text") return false;
    const values = records.map(function (record) { return cleanText(record[field.name]); }).filter(Boolean);
    return values.length >= 3 && new Set(values).size <= 8 && new Set(values).size > 1;
  });

  const distribution = [];
  if (categoryField) {
    const counts = {};
    records.forEach(function (record) {
      const value = cleanText(record[categoryField.name]);
      if (value) counts[value] = (counts[value] || 0) + 1;
    });
    Object.keys(counts).sort(function (left, right) { return counts[right] - counts[left]; }).slice(0, 8).forEach(function (value) {
      distribution.push({ label: value, count: counts[value] });
    });
  }

  const repeatedValues = firstField && records.length > 0
    ? records.map(function (record) { return cleanText(record[firstField.name]); }).filter(Boolean).length -
      new Set(records.map(function (record) { return cleanText(record[firstField.name]); }).filter(Boolean)).size
    : 0;

  return {
    totalCells: totalCells,
    missingCells: missingCells,
    completeness: totalCells ? Math.round(((totalCells - missingCells) / totalCells) * 100) : null,
    numericTotals: numericTotals,
    categoryField: categoryField,
    distribution: distribution,
    repeatedValues: repeatedValues
  };
}

function renderMetricCards(project, elementId) {
  const definition = ensureAppDefinition(project);
  const profile = getDataProfile(project);
  const metrics = [
    { label: definition.recordName, value: project.records.length, foot: project.records.length ? "In this application" : "Add your first record to begin" },
    { label: "Data completeness", value: profile.completeness === null ? "—" : `${profile.completeness}%`, foot: profile.totalCells ? `${profile.missingCells} blank values across your records` : "No records to check yet" }
  ];

  if (profile.categoryField) {
    const distinctCount = new Set(project.records.map(function (record) { return cleanText(record[profile.categoryField.name]); }).filter(Boolean)).size;
    metrics.push({ label: `Different ${profile.categoryField.name.toLowerCase()} values`, value: distinctCount, foot: "Based on your current records" });
  }
  if (profile.numericTotals.length) {
    const total = profile.numericTotals[0];
    metrics.push({ label: `Total ${total.field.name.toLowerCase()}`, value: total.total.toLocaleString(undefined, { maximumFractionDigits: 2 }), foot: `${total.count} numeric values · source units` });
  }
  if (metrics.length < 3) {
    metrics.push({ label: "Data fields", value: definition.fields.length, foot: project.fileName ? "Detected from your spreadsheet" : "Ready for your records" });
  }

  document.querySelector(`#${elementId}`).innerHTML = metrics.slice(0, 4).map(function (metric) {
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

function formatRecordCell(project, column, value) {
  const safeValue = escapeHtml(value);
  if (!safeValue) return '<span class="blank-cell">—</span>';
  const field = getFieldDefinition(project, column);
  if (field.type === "choice" && /status|stage|priority/i.test(column)) {
    const normalizedValue = String(value).toLowerCase();
    let tone = "";
    if (/active|complete|completed|paid|approved|done|delivered/.test(normalizedValue)) tone = "is-positive";
    if (/pending|progress|waiting|medium|review/.test(normalizedValue)) tone = "is-warning";
    if (/overdue|cancelled|canceled|inactive|failed|high|low stock/.test(normalizedValue)) tone = "is-negative";
    return `<span class="cell-status ${tone}">${safeValue}</span>`;
  }
  return safeValue;
}

function makeTableBody(project, searchValue, canEdit, filterColumn, filterValue) {
  const searchText = (searchValue || "").toLowerCase().trim();
  const matches = project.records.filter(function (record) {
    const matchesSearch = visibleColumns(project).some(function (column) {
      return String(record[column] || "").toLowerCase().includes(searchText);
    });
    const matchesFilter = !filterColumn || !filterValue || String(record[filterColumn] || "") === filterValue;
    return matchesSearch && matchesFilter;
  });

  if (matches.length === 0) {
    const message = project.records.length === 0 ? `No ${ensureAppDefinition(project).recordName.toLowerCase()} yet. Add the first one to get started.` : "No records match these filters.";
    return { rows: `<tr><td class="table-empty" colspan="${visibleColumns(project).length + (canEdit ? 1 : 0)}">${escapeHtml(message)}</td></tr>`, count: 0, total: project.records.length };
  }

  const rows = matches.map(function (record) {
    const cells = visibleColumns(project).map(function (column) {
      const value = cleanText(record[column]);
      return `<td title="${escapeHtml(value)}">${formatRecordCell(project, column, value)}</td>`;
    });
    if (canEdit) {
      const recordId = escapeHtml(record._sheetsoftId || "");
      cells.push(`<td><span class="row-actions"><button class="table-action" type="button" data-record-action="edit" data-record-id="${recordId}">Edit</button><button class="table-action delete-action" type="button" data-record-action="delete" data-record-id="${recordId}">Delete</button></span></td>`);
    }
    return `<tr>${cells.join("")}</tr>`;
  });

  return { rows: rows.join(""), count: matches.length, total: project.records.length };
}

function renderTable(project, headId, bodyId, footId, searchValue, canEdit, filterColumn, filterValue) {
  const tableResult = makeTableBody(project, searchValue, canEdit, filterColumn, filterValue);
  document.querySelector(`#${headId}`).innerHTML = makeTableHead(project, canEdit);
  document.querySelector(`#${bodyId}`).innerHTML = tableResult.rows;
  document.querySelector(`#${footId}`).textContent = tableResult.count === tableResult.total
    ? `Showing ${tableResult.total} ${ensureAppDefinition(project).entityName.toLowerCase()} record${tableResult.total === 1 ? "" : "s"}`
    : `Showing ${tableResult.count} of ${tableResult.total} records`;
}

function renderPublicNavigation(project) {
  const definition = ensureAppDefinition(project);
  const enabledPages = definition.pages.filter(function (page) { return page.enabled; });
  document.querySelector("#public-app-navigation").innerHTML = enabledPages.map(function (page) {
    return `<button type="button" data-preview-page="${escapeHtml(page.id)}">${escapeHtml(page.name)}</button>`;
  }).join("");
  if (!enabledPages.some(function (page) { return page.id === currentPublicPage; })) {
    currentPublicPage = enabledPages[0] ? enabledPages[0].id : "records";
  }
  showPublicPage(currentPublicPage);
}

function showPublicPage(pageId) {
  currentPublicPage = pageId;
  document.querySelectorAll("[data-public-page]").forEach(function (page) {
    page.hidden = page.dataset.publicPage !== pageId;
  });
  document.querySelectorAll("[data-preview-page]").forEach(function (button) {
    const isActive = button.dataset.previewPage === pageId;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-current", isActive ? "page" : "false");
  });
}

function renderRecordFilter(project) {
  const field = getDataProfile(project).categoryField;
  const filterWrap = document.querySelector("#public-filter-wrap");
  const filter = document.querySelector("#public-record-filter");
  const currentValue = filter.value;
  if (!field) {
    filterWrap.hidden = true;
    filter.innerHTML = '<option value="">All records</option>';
    return;
  }

  const values = Array.from(new Set(project.records.map(function (record) { return cleanText(record[field.name]); }).filter(Boolean))).sort();
  filter.innerHTML = `<option value="">All ${escapeHtml(field.name.toLowerCase())} values</option>${values.map(function (value) {
    return `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`;
  }).join("")}`;
  filter.value = values.includes(currentValue) ? currentValue : "";
  filterWrap.hidden = values.length < 2;
}

function renderInsights(project) {
  const profile = getDataProfile(project);
  const distribution = document.querySelector("#public-distribution");
  const distributionTitle = document.querySelector("#public-distribution-title");
  const distributionNote = document.querySelector("#public-distribution-note");

  if (!project.records.length) {
    distributionTitle.textContent = "Record breakdown";
    distributionNote.textContent = "Insights will appear when you add records.";
    distribution.innerHTML = '<p class="insight-empty">This app has no records yet. Add a record from the Overview or Records page to start seeing data summaries.</p>';
  } else if (profile.distribution.length) {
    const maximum = profile.distribution[0].count;
    distributionTitle.textContent = `By ${profile.categoryField.name.toLowerCase()}`;
    distributionNote.textContent = `${profile.distribution.length} values shown · based on ${project.records.length} records`;
    distribution.innerHTML = profile.distribution.map(function (item) {
      const width = Math.max(5, Math.round((item.count / maximum) * 100));
      const percent = Math.round((item.count / project.records.length) * 100);
      return `<div class="distribution-row"><span class="distribution-label" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</span><span class="distribution-bar"><i style="width:${width}%"></i></span><span class="distribution-value">${item.count} · ${percent}%</span></div>`;
    }).join("");
  } else if (profile.numericTotals.length) {
    distributionTitle.textContent = "Numeric totals";
    distributionNote.textContent = "Totals use the values found in each numeric field.";
    distribution.innerHTML = profile.numericTotals.map(function (summary) {
      return `<div class="quality-row"><span>${escapeHtml(summary.field.name)} · ${summary.count} values</span><b>${summary.total.toLocaleString(undefined, { maximumFractionDigits: 2 })}</b></div>`;
    }).join("");
  } else {
    distributionTitle.textContent = "Record breakdown";
    distributionNote.textContent = "Add a category or status field to group records.";
    distribution.innerHTML = '<p class="insight-empty">No category or status field was identified yet. You can still search, edit, and export your records.</p>';
  }

  const quality = document.querySelector("#public-quality-summary");
  if (!project.records.length) {
    quality.innerHTML = '<p class="insight-empty">Data quality checks will appear after you add records.</p>';
    return;
  }
  quality.innerHTML = `<div class="quality-row"><span>Filled cells</span><b>${profile.completeness}%</b></div><div class="quality-row"><span>Blank cells</span><b>${profile.missingCells}</b></div><div class="quality-row"><span>Repeated ${escapeHtml(ensureAppDefinition(project).entityName.toLowerCase())} labels</span><b>${profile.repeatedValues}</b></div><p class="quality-footnote">Repeated labels may be intentional. Review them before using this data for decisions.</p>`;
}

function exportProjectCsv(project) {
  if (!project || !project.columns.length) {
    showToast("There are no fields to export yet.");
    return;
  }

  function escapeCsvCell(value) {
    const text = String(value ?? "");
    return `"${text.replace(/"/g, '""')}"`;
  }

  const lines = [project.columns.map(escapeCsvCell).join(",")];
  project.records.forEach(function (record) {
    lines.push(project.columns.map(function (column) { return escapeCsvCell(record[column]); }).join(","));
  });

  const file = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const downloadLink = document.createElement("a");
  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sheetsoft-data";
  downloadLink.href = URL.createObjectURL(file);
  downloadLink.download = `${safeName}.csv`;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(function () { URL.revokeObjectURL(downloadLink.href); }, 1000);
  showToast(`Exported ${project.records.length} records to CSV.`);
}

// Create a standalone HTML app the user can save and open in a browser.
function makeStandaloneApp(project) {
  const appDefinition = ensureAppDefinition(project);
  const appData = {
    id: project.id,
    name: project.name,
    description: project.description,
    columns: project.columns,
    fields: appDefinition.fields,
    pages: appDefinition.pages.filter(function (page) { return page.enabled; }),
    records: project.records
  };

  // Escape the opening angle bracket so imported text cannot close this script tag.
  const safeAppData = JSON.stringify(appData).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f7f8f4">
  <title>${escapeHtml(project.name)} · SheetSoft app</title>
  <style>
    :root { color-scheme: light; font-family: Arial, sans-serif; color: #26372d; background: #f7f8f4; }
    * { box-sizing: border-box; }
    body { margin: 0; }
    button, input { font: inherit; }
    button { cursor: pointer; }
    .topbar { display: flex; min-height: 68px; align-items: center; justify-content: space-between; gap: 18px; padding: 12px max(20px, calc((100% - 1180px) / 2)); border-bottom: 1px solid #e2e7df; background: #fff; }
    .brand { display: flex; align-items: center; gap: 10px; color: #26372d; font-size: 18px; font-weight: 700; text-decoration: none; }
    .brand-mark { display: grid; width: 27px; height: 27px; grid-template-columns: 1fr 1fr; gap: 3px; transform: rotate(-7deg); }
    .brand-mark i { border-radius: 2px; background: #294332; }
    .brand-mark i:nth-child(2) { background: #78975c; }
    .brand-mark i:nth-child(3) { background: #a8c889; }
    .brand-note { color: #718075; font-size: 12px; }
    main { width: min(1180px, calc(100% - 40px)); margin: 42px auto; }
    .intro { display: flex; align-items: end; justify-content: space-between; gap: 24px; margin-bottom: 24px; }
    .eyebrow { margin: 0 0 8px; color: #68834f; font-size: 11px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; }
    h1 { margin: 0; font-size: clamp(28px, 4vw, 40px); letter-spacing: -.04em; }
    .description { max-width: 620px; margin: 9px 0 0; color: #68766b; line-height: 1.6; }
    .actions { display: flex; flex-wrap: wrap; gap: 9px; }
    .page-nav { display: flex; gap: 5px; margin: 0 0 18px; padding-bottom: 9px; border-bottom: 1px solid #e2e7df; }
    .page-nav button { min-height: 36px; padding: 0 12px; border: 0; border-radius: 5px; background: transparent; color: #68766b; font-weight: 700; }
    .page-nav button[aria-current="page"] { background: #eaf0e4; color: #3d5b33; }
    .app-page[hidden] { display: none; }
    .button { min-height: 40px; padding: 0 14px; border: 1px solid #d5ddd3; border-radius: 6px; background: #fff; color: #34483a; font-weight: 700; }
    .button:hover { background: #f0f4ec; }
    .button-primary { border-color: #263c2e; background: #263c2e; color: #fff; }
    .button-primary:hover { background: #365442; }
    .metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 13px; margin-bottom: 20px; }
    .metric { min-height: 100px; padding: 18px; border: 1px solid #e0e6dd; border-radius: 8px; background: #fff; }
    .metric span, .metric small { display: block; color: #718075; }
    .metric b { display: block; margin: 8px 0 4px; font-size: 25px; }
    .metric small { font-size: 12px; }
    .panel { overflow: hidden; border: 1px solid #e0e6dd; border-radius: 8px; background: #fff; }
    .panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px; border-bottom: 1px solid #e8ece6; }
    .panel-heading h2 { margin: 0; font-size: 17px; }
    .panel-heading p { margin: 5px 0 0; color: #718075; font-size: 13px; }
    .search { width: min(280px, 100%); min-height: 38px; padding: 0 11px; border: 1px solid #d5ddd3; border-radius: 6px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; text-align: left; }
    th, td { min-width: 120px; padding: 12px 14px; border-bottom: 1px solid #edf0eb; font-size: 13px; }
    th { background: #fafbf8; color: #66746a; font-size: 11px; }
    tr:last-child td { border-bottom: 0; }
    .cell-actions { display: flex; gap: 8px; }
    .text-button { border: 0; background: transparent; color: #4d7040; font-size: 12px; font-weight: 700; }
    .delete-button { color: #a34f40; }
    .empty { padding: 34px 16px; color: #718075; text-align: center; }
    .table-foot { padding: 12px 16px; border-top: 1px solid #edf0eb; color: #718075; font-size: 12px; }
    .notice { margin: 17px 0 0; color: #758177; font-size: 12px; line-height: 1.5; }
    dialog { width: min(520px, calc(100% - 28px)); max-height: 85vh; padding: 0; border: 1px solid #dce3d9; border-radius: 10px; box-shadow: 0 20px 60px #17251c33; }
    dialog::backdrop { background: #17251c66; }
    .form { padding: 22px; }
    .form h2 { margin: 0 0 5px; }
    .form-intro { margin: 0 0 18px; color: #718075; font-size: 13px; }
    .fields { display: grid; max-height: 52vh; gap: 13px; overflow: auto; padding: 2px; }
    .field label { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 700; }
    .field input { width: 100%; min-height: 39px; padding: 8px 10px; border: 1px solid #d5ddd3; border-radius: 5px; }
    .form-error { min-height: 20px; margin: 9px 0; color: #a34f40; font-size: 13px; }
    .form-actions { display: flex; justify-content: end; gap: 8px; padding-top: 6px; }
    .toast { position: fixed; right: 18px; bottom: 18px; max-width: calc(100% - 36px); padding: 12px 16px; border-radius: 6px; background: #263c2e; color: #fff; box-shadow: 0 8px 24px #17251c33; }
    .toast[hidden] { display: none; }
    :focus-visible { outline: 3px solid #91ad75; outline-offset: 2px; }
    @media (max-width: 700px) {
      main { margin-top: 28px; }
      .topbar, .intro, .panel-heading { align-items: stretch; flex-direction: column; }
      .topbar { padding-inline: 20px; }
      .intro { align-items: start; }
      .metrics { grid-template-columns: 1fr; gap: 9px; }
      .metric { min-height: 84px; }
      .panel-heading { gap: 12px; }
      .search { width: 100%; }
      th, td { padding: 10px; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <a class="brand" href="#main"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span id="brand-name"></span></a>
    <span class="brand-note">A local app made with SheetSoft</span>
  </header>
  <main id="main">
    <section class="intro" aria-labelledby="app-title">
      <div><p class="eyebrow">Your workspace</p><h1 id="app-title"></h1><p class="description" id="app-description"></p></div>
      <div class="actions"><button class="button" id="export-button" type="button">Download data</button><button class="button button-primary" id="add-button" type="button">Add record</button></div>
    </section>
    <nav class="page-nav" id="page-nav" aria-label="Application pages"></nav>
    <section class="app-page" data-app-page="overview"><section class="metrics" id="metrics" aria-label="Application summary"></section><section class="panel"><div class="panel-heading"><div><h2>About this workspace</h2><p id="overview-note"></p></div></div><div class="table-foot" id="overview-fields"></div></section></section>
    <section class="app-page" data-app-page="records" hidden><section class="panel" aria-labelledby="records-title">
      <div class="panel-heading"><div><h2 id="records-title">Records</h2><p>Search and manage the information in this app.</p></div><label><span hidden>Search records</span><input class="search" id="search" type="search" placeholder="Search records" aria-label="Search records"></label></div>
      <div class="table-wrap"><table><thead id="table-head"></thead><tbody id="table-body"></tbody></table></div>
      <div class="table-foot" id="table-foot"></div>
    </section></section>
    <section class="app-page" data-app-page="insights" hidden><section class="panel"><div class="panel-heading"><div><h2>Data quality</h2><p>These summaries use only the records in this app.</p></div></div><div class="metrics" id="insight-metrics"></div></section></section>
    <p class="notice">Your records are stored in this browser on this device. This standalone app does not sync to SheetSoft or other devices.</p>
  </main>
  <dialog id="record-dialog" aria-labelledby="form-title"><form class="form" id="record-form"><h2 id="form-title">Add a record</h2><p class="form-intro">Fill in the details below, then save your changes.</p><div class="fields" id="fields"></div><p class="form-error" id="form-error" role="alert"></p><div class="form-actions"><button class="button" id="cancel-button" type="button">Cancel</button><button class="button button-primary" type="submit">Save record</button></div></form></dialog>
  <p class="toast" id="toast" role="status" aria-live="polite" hidden></p>
  <script>
    // These details were included when SheetSoft created this app file.
    const app = ${safeAppData};
    const storageKey = 'sheetsoft-app-' + app.id;
    let records = app.records.map(function (record) { return Object.assign({}, record); });
    let recordBeingEdited = '';
    let activePageId = '';
    let canSaveInBrowser = true;
    let toastTimer;

    try {
      const savedRecords = localStorage.getItem(storageKey);
      if (savedRecords) records = JSON.parse(savedRecords);
    } catch (error) {
      // This browser may block local storage for files opened from the computer.
      canSaveInBrowser = false;
    }

    function escapeHtml(value) {
      return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function showToast(message) {
      const toast = document.querySelector('#toast');
      toast.textContent = message;
      toast.hidden = false;
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(function () { toast.hidden = true; }, 2800);
    }

    function saveRecords() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(records));
        return true;
      } catch (error) {
        canSaveInBrowser = false;
        showToast('The browser could not save this change. Download your data to keep a copy.');
        return false;
      }
    }

    function renderApp() {
      document.title = app.name + ' · SheetSoft app';
      document.querySelector('#brand-name').textContent = app.name;
      document.querySelector('#app-title').textContent = app.name;
      document.querySelector('#app-description').textContent = app.description || 'A simple workspace for your records.';

      const enabledPages = app.pages && app.pages.length ? app.pages : [
        { id: 'overview', name: 'Overview' },
        { id: 'records', name: 'Records' }
      ];
      if (!enabledPages.some(function (page) { return page.id === activePageId; })) {
        activePageId = enabledPages[0].id;
      }
      document.querySelector('#page-nav').innerHTML = enabledPages.map(function (page) {
        const isActive = page.id === activePageId;
        return '<button type="button" data-page="' + escapeHtml(page.id) + '" aria-current="' + (isActive ? 'page' : 'false') + '">' + escapeHtml(page.name) + '</button>';
      }).join('');
      document.querySelectorAll('[data-app-page]').forEach(function (page) {
        page.hidden = page.dataset.appPage !== activePageId;
      });
      document.querySelector('#overview-note').textContent = app.description || 'A simple workspace for your records.';
      document.querySelector('#overview-fields').textContent = 'Fields in this app: ' + app.columns.join(', ');
      document.querySelector('.notice').textContent = canSaveInBrowser
        ? 'Your records are stored in this browser on this device. This standalone app does not sync to SheetSoft or other devices.'
        : 'This browser may not save changes to a local HTML file. Download your data after making changes to keep a copy.';

      const filledValues = records.reduce(function (total, record) {
        return total + app.columns.filter(function (column) { return String(record[column] || '').trim() !== ''; }).length;
      }, 0);
      const totalValues = records.length * app.columns.length;
      const completeness = totalValues ? Math.round((filledValues / totalValues) * 100) + '%' : '—';
      const blankValues = totalValues - filledValues;
      document.querySelector('#metrics').innerHTML =
        '<article class="metric"><span>Total records</span><b>' + records.length + '</b><small>Saved in this browser</small></article>' +
        '<article class="metric"><span>Data fields</span><b>' + app.columns.length + '</b><small>Based on your starting point</small></article>' +
        '<article class="metric"><span>Data completeness</span><b>' + completeness + '</b><small>Filled values across your records</small></article>';
      document.querySelector('#insight-metrics').innerHTML =
        '<article class="metric"><span>Filled values</span><b>' + filledValues + '</b><small>Across all records and fields</small></article>' +
        '<article class="metric"><span>Blank values</span><b>' + blankValues + '</b><small>Review these if they are unexpected</small></article>' +
        '<article class="metric"><span>Fields available</span><b>' + app.columns.length + '</b><small>From your spreadsheet or idea</small></article>';

      document.querySelector('#table-head').innerHTML = '<tr>' + app.columns.map(function (column) {
        return '<th scope="col">' + escapeHtml(column) + '</th>';
      }).join('') + '<th scope="col"><span hidden>Record actions</span></th></tr>';

      const searchText = document.querySelector('#search').value.trim().toLowerCase();
      const matchingRecords = records.filter(function (record) {
        return app.columns.some(function (column) {
          return String(record[column] || '').toLowerCase().includes(searchText);
        });
      });

      if (matchingRecords.length === 0) {
        const emptyText = records.length === 0 ? 'No records yet. Add one to get started.' : 'No records match your search.';
        document.querySelector('#table-body').innerHTML = '<tr><td class="empty" colspan="' + (app.columns.length + 1) + '">' + emptyText + '</td></tr>';
      } else {
        document.querySelector('#table-body').innerHTML = matchingRecords.map(function (record) {
          const rowId = escapeHtml(record._sheetsoftId || '');
          const cells = app.columns.map(function (column) {
            const value = String(record[column] == null ? '' : record[column]);
            return '<td>' + (value ? escapeHtml(value) : '<span aria-label="Empty">—</span>') + '</td>';
          }).join('');
          return '<tr>' + cells + '<td><div class="cell-actions"><button class="text-button" type="button" data-edit="' + rowId + '">Edit</button><button class="text-button delete-button" type="button" data-delete="' + rowId + '">Delete</button></div></td></tr>';
        }).join('');
      }
      document.querySelector('#table-foot').textContent = 'Showing ' + matchingRecords.length + ' of ' + records.length + ' record' + (records.length === 1 ? '' : 's');
    }

    function openRecordForm(recordId) {
      const record = records.find(function (item) { return item._sheetsoftId === recordId; });
      recordBeingEdited = record ? recordId : '';
      document.querySelector('#form-title').textContent = record ? 'Edit record' : 'Add a record';
      document.querySelector('#form-error').textContent = '';
      document.querySelector('#fields').innerHTML = app.columns.map(function (column, index) {
        const field = app.fields.find(function (item) { return item.name === column; }) || { type: 'text', required: index === 0 };
        const inputType = ['email', 'url', 'tel', 'date', 'number'].includes(field.type) ? field.type : 'text';
        const currentValue = record ? record[column] : '';
        const required = field.required ? 'required' : '';
        const step = field.type === 'number' ? 'step="any"' : '';
        return '<div class="field"><label for="field-' + index + '">' + escapeHtml(column) + (field.required ? ' · required' : '') + '</label><input id="field-' + index + '" name="field-' + index + '" data-column="' + escapeHtml(column) + '" type="' + inputType + '" maxlength="300" value="' + escapeHtml(currentValue) + '" ' + required + ' ' + step + '></div>';
      }).join('');
      document.querySelector('#record-dialog').showModal();
      document.querySelector('#fields input')?.focus();
    }

    function exportCsv() {
      function escapeCsv(value) { return '"' + String(value == null ? '' : value).replace(/\"/g, '\"\"') + '"'; }
      const lines = [app.columns.map(escapeCsv).join(',')];
      records.forEach(function (record) {
        lines.push(app.columns.map(function (column) { return escapeCsv(record[column]); }).join(','));
      });
      const file = new Blob(['\\uFEFF' + lines.join('\\r\\n')], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = app.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-data.csv';
      link.click();
      window.setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
      showToast('Your data download is ready.');
    }

    document.querySelector('#add-button').addEventListener('click', function () { openRecordForm(''); });
    document.querySelector('#export-button').addEventListener('click', exportCsv);
    document.querySelector('#cancel-button').addEventListener('click', function () { document.querySelector('#record-dialog').close(); });
    document.querySelector('#search').addEventListener('input', renderApp);
    document.querySelector('#table-body').addEventListener('click', function (event) {
      const editButton = event.target.closest('[data-edit]');
      const deleteButton = event.target.closest('[data-delete]');
      if (editButton) openRecordForm(editButton.dataset.edit);
      if (deleteButton) {
        const record = records.find(function (item) { return item._sheetsoftId === deleteButton.dataset.delete; });
        if (!record || !window.confirm('Delete this record? This cannot be undone.')) return;
        records = records.filter(function (item) { return item._sheetsoftId !== deleteButton.dataset.delete; });
        const wasSaved = saveRecords();
        renderApp();
        if (wasSaved) showToast('Record deleted.');
      }
    });
    document.querySelector('#record-form').addEventListener('submit', function (event) {
      event.preventDefault();
      const formFields = Array.from(document.querySelectorAll('#fields input'));
      const record = { _sheetsoftId: recordBeingEdited || (Date.now().toString(36) + Math.random().toString(36).slice(2)) };
      formFields.forEach(function (field) { record[field.dataset.column] = field.value.trim(); });
      if (recordBeingEdited) {
        records = records.map(function (item) { return item._sheetsoftId === recordBeingEdited ? record : item; });
      } else {
        records.unshift(record);
      }
      const wasSaved = saveRecords();
      document.querySelector('#record-dialog').close();
      renderApp();
      if (wasSaved) showToast(recordBeingEdited ? 'Record updated.' : 'Record added.');
    });

    document.querySelector('#page-nav').addEventListener('click', function (event) {
      const button = event.target.closest('[data-page]');
      if (!button) return;
      activePageId = button.dataset.page;
      document.querySelectorAll('[data-app-page]').forEach(function (page) {
        page.hidden = page.dataset.appPage !== button.dataset.page;
      });
      document.querySelectorAll('#page-nav button').forEach(function (pageButton) {
        pageButton.setAttribute('aria-current', pageButton === button ? 'page' : 'false');
      });
    });

    renderApp();
  </script>
</body>
</html>`;
}

function downloadStandaloneApp(project) {
  if (!project) return;
  const appFile = new Blob([makeStandaloneApp(project)], { type: "text/html;charset=utf-8" });
  const downloadLink = document.createElement("a");
  const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sheetsoft-app";
  downloadLink.href = URL.createObjectURL(appFile);
  downloadLink.download = `${safeName}.html`;
  document.body.appendChild(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(function () { URL.revokeObjectURL(downloadLink.href); }, 1000);
  showToast("Downloaded the app file. It includes the current records.");
}

function renderApplication(project) {
  const definition = ensureAppDefinition(project);
  renderMetricCards(project, "runtime-summary");
  renderMetricCards(project, "public-runtime-summary");
  renderTable(project, "runtime-table-head", "runtime-table-body", "runtime-table-foot", "", true);
  renderTable(project, "data-table-head", "data-table-body", "data-table-foot", document.querySelector("#record-search").value, true);
  renderRecordFilter(project);
  renderTable(project, "public-table-head", "public-table-body", "public-table-foot", document.querySelector("#public-record-search").value, true, getDataProfile(project).categoryField?.name, document.querySelector("#public-record-filter").value);
  document.querySelector("#data-table-title").textContent = project.fileName ? project.sheetName : definition.recordName;
  document.querySelector("#public-table-title").textContent = project.fileName ? project.sheetName : definition.recordName;
  document.querySelector("#public-records-title").textContent = definition.recordName;
  document.querySelector("#public-record-count-label").textContent = `${project.records.length} ${definition.recordName.toLowerCase()} · ${definition.fields.length} fields`;
  document.querySelector("#public-app-brand b").textContent = project.name;
  document.querySelector("#public-app-title").textContent = project.name;
  document.querySelector("#public-app-description").textContent = project.description;
  document.querySelector("#public-overview-note").textContent = project.records.length
    ? `This app is organized around ${definition.recordName.toLowerCase()}. Summaries refresh from your ${project.records.length} saved record${project.records.length === 1 ? "" : "s"}.`
    : `This app is ready for ${definition.recordName.toLowerCase()}. Add your first record to populate the dashboard.`;
  document.querySelector("#public-field-list").innerHTML = definition.fields.map(function (field) {
    return `<span class="public-field-chip" title="Suggested field type: ${escapeHtml(field.type)}">${escapeHtml(field.name)}</span>`;
  }).join("");
  renderPublicNavigation(project);
  renderInsights(project);
}

function renderApplicationDetails(project) {
  const definition = ensureAppDefinition(project);
  const rows = [
    ["Name", project.name],
    ["Description", project.description],
    ["Created", new Date(project.createdAt).toLocaleString()],
    ["Starting point", projectSourceLabel(project)],
    ["Source file", project.fileName || "No file uploaded"],
    ["Worksheet", project.sheetName || "—"],
    ["Data fields and suggested types", definition.fields.map(function (field) { return `${field.name} (${field.type})`; }).join(", ")],
    ["Generated pages", definition.pages.filter(function (page) { return page.enabled; }).map(function (page) { return page.name; }).join(", ")],
    ["Suggestion method", definition.suggestionSource],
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
  const appDefinition = ensureAppDefinition(project);
  recordBeingEdited = recordId || "";
  const record = recordBeingEdited
    ? project.records.find(function (item) { return item._sheetsoftId === recordBeingEdited; })
    : null;
  document.querySelector("#record-dialog-title").textContent = record ? "Edit record" : "Add a record";
  document.querySelector("#record-form-error").textContent = "";
  document.querySelector("#record-fields").innerHTML = project.columns.map(function (column, index) {
    const fieldValue = record ? record[column] : "";
    const field = appDefinition.fields.find(function (item) { return item.name === column; }) || { type: "text", options: [] };
    const required = field.required ? "required" : "";
    const fieldTypeLabel = `<span class="field-type-label">Suggested: ${escapeHtml(field.type)}</span>`;
    if (field.type === "choice") {
      const values = Array.from(new Set((field.options || []).concat(project.records.map(function (item) { return cleanText(item[column]); })).filter(Boolean)));
      const hasCurrentValue = values.includes(fieldValue);
      const selectValue = fieldValue && !hasCurrentValue ? "__other__" : fieldValue;
      const options = values.map(function (value) {
        return `<option value="${escapeHtml(value)}" ${value === selectValue ? "selected" : ""}>${escapeHtml(value)}</option>`;
      }).join("");
      const otherSelected = selectValue === "__other__";
      const otherInput = `<input class="text-input" data-custom-choice="${index}" type="text" maxlength="300" placeholder="Enter a new value" value="${escapeHtml(otherSelected ? fieldValue : "")}" ${otherSelected ? "" : "hidden"} ${otherSelected && field.required ? "required" : ""}>`;
      return `<div class="record-field"><label for="record-field-${index}">${escapeHtml(column)}${field.required ? " · required" : ""}${fieldTypeLabel}</label><div class="record-select-field"><select class="text-input" id="record-field-${index}" name="record-field-${index}" data-column="${escapeHtml(column)}" data-field-type="choice" ${required}><option value="">Choose a value</option>${options}<option value="__other__" ${otherSelected ? "selected" : ""}>Enter another value…</option></select>${otherInput}</div></div>`;
    }

    const inputType = ["email", "url", "tel", "date", "number"].includes(field.type) ? field.type : "text";
    const step = field.type === "number" ? 'step="any"' : "";
    return `<div class="record-field"><label for="record-field-${index}">${escapeHtml(column)}${field.required ? " · required" : ""}${fieldTypeLabel}</label><input class="text-input" id="record-field-${index}" name="record-field-${index}" data-column="${escapeHtml(column)}" data-field-type="${escapeHtml(field.type)}" type="${inputType}" maxlength="300" value="${escapeHtml(fieldValue)}" ${required} ${step}></div>`;
  }).join("");
  document.querySelectorAll("[data-field-type='choice']").forEach(function (select) {
    select.addEventListener("change", function () {
      const customInput = select.parentElement.querySelector("[data-custom-choice]");
      const isCustom = select.value === "__other__";
      customInput.hidden = !isCustom;
      customInput.required = isCustom && select.required;
      if (isCustom) customInput.focus();
    });
  });
  recordDialog.showModal();
  document.querySelector("#record-fields input, #record-fields select")?.focus();
}

function getRecordFieldValue(field) {
  if (field.matches("select[data-field-type='choice']") && field.value === "__other__") {
    return cleanText(field.parentElement.querySelector("[data-custom-choice]").value);
  }
  return cleanText(field.value);
}

function saveRecord(event) {
  event.preventDefault();
  const project = getProject(currentProjectId);
  if (!project) return;
  const fields = Array.from(document.querySelectorAll("#record-fields input[data-column], #record-fields select[data-column]"));
  const firstValue = getRecordFieldValue(fields[0]);
  if (!firstValue) {
    document.querySelector("#record-form-error").textContent = "Add a value to the first field before saving.";
    fields[0]?.focus();
    return;
  }

  const record = { _sheetsoftId: recordBeingEdited || makeId() };
  fields.forEach(function (field) {
    record[field.dataset.column] = getRecordFieldValue(field);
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

  if (event.target.closest("#download-generated-app")) {
    downloadStandaloneApp(getProject(currentProjectId));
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
  const previewPageButton = event.target.closest("[data-preview-page]");
  if (previewPageButton) {
    showPublicPage(previewPageButton.dataset.previewPage);
  }
  const recordAction = event.target.closest("[data-record-action]");
  if (recordAction) {
    if (recordAction.dataset.recordAction === "edit") openRecordDialog(recordAction.dataset.recordId);
    if (recordAction.dataset.recordAction === "delete") deleteRecord(recordAction.dataset.recordId);
  }
  if (event.target.closest("[data-add-record]") || event.target.closest("#add-record-button")) {
    openRecordDialog("");
  }
  if (event.target.closest("[data-close-dialog]")) recordDialog.close();
  if (event.target.closest("#builder-export-csv") || event.target.closest("#public-export-csv")) {
    exportProjectCsv(getProject(currentProjectId));
  }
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
  pendingProjectPlan = buildProjectPlan();
  showProjectReview(pendingProjectPlan);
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
  if (project) renderTable(project, "public-table-head", "public-table-body", "public-table-foot", this.value, true, getDataProfile(project).categoryField?.name, document.querySelector("#public-record-filter").value);
});
document.querySelector("#public-record-filter").addEventListener("change", function () {
  const project = getProject(currentProjectId);
  if (project) renderTable(project, "public-table-head", "public-table-body", "public-table-foot", document.querySelector("#public-record-search").value, true, getDataProfile(project).categoryField?.name, this.value);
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
  currentPublicPage = "overview";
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
