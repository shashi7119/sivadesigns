import React, { useState, useRef, useEffect } from "react";
import { Container, Row, Dropdown, Form, Modal, Button } from "react-bootstrap";
import { useAuth } from "../context/AuthContext";
import { PERMISSIONS } from "../constants/permissions";
import axios from "axios";
import DataTable from "datatables.net-react";
import Select from "datatables.net-select-dt";
import FixedHeader from "datatables.net-fixedcolumns-dt";
import Responsive from "datatables.net-responsive-dt";
import DT from "datatables.net-dt";
import $ from "jquery";
import "../css/Styles.css";
import "../css/DataTable.css";

// Add styles for editable cells
const editableCellStyles = document.createElement("style");
editableCellStyles.innerHTML = `
  .editable-cell { cursor: pointer; }
  .editable-cell:hover { background-color: #e9ecef !important; }
  .editing { padding: 0 !important; }
  .editing input { width: 100%; height: 100%; padding: 8px; box-sizing: border-box; }
  .not-authorized .editable-cell { cursor: not-allowed; }
  .not-authorized .editable-cell:hover { background-color: transparent !important; }
  td:not(.editable-cell) { cursor: default; }
  .not-authorized .editable-cell { cursor: not-allowed; background-color: transparent !important; }
  .not-authorized .editable-cell:hover { background-color: transparent !important; }
`;
document.head.appendChild(editableCellStyles);

const API_URL = 'https://www.wynstarcreations.com/seyal/api';

DataTable.use(Responsive);
DataTable.use(Select);
DataTable.use(FixedHeader);
DataTable.use(DT);

const emptyFilters = {
  fromDate: "",
  toDate: "",
  customer: "",
  machine: "",
  fabric: "",
  shade: "",
  construction: "",
};

function Batch() {
  const table = useRef();
  const submittedFiltersRef = useRef(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [options, setOptions] = useState({
    customers: [],
    machines: [],
    fabrics: [],
    shades: [],
    constructions: [],
  });
  const { user, isAuthenticated, permissions, canAccess } = useAuth();

  const canEditBatch = canAccess(PERMISSIONS.BATCH_EDIT_VIEW, [
    "admin",
    "PA",
    "editor",
  ]);
  const canPrintBatch = permissions.includes(PERMISSIONS.BATCH_PRINT_VIEW);
  const canCompleteBatch = canAccess(PERMISSIONS.FINISHING_CREATE);
  const canOutward = canAccess(PERMISSIONS.OUTWARD_CREATE, ["admin", "PA", "PM"]);

  // Outward popup: send the selected batches to a supplier for Dyeing / Washing / RFD / Crinkle / Singeing
  const emptyOutward = { pides: [], batchNos: [], supplier_id: "", type: "" };
  const [outward, setOutward] = useState(emptyOutward);
  const [showOutward, setShowOutward] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [savingOutward, setSavingOutward] = useState(false);

  // Reload DataTable when tab becomes active (user returns after idle)
  useEffect(() => {
    const currentTable = table.current;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && currentTable) {
        const api = currentTable.dt();
        api.ajax.reload();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      // Clean up any existing cell edit states
      $(".editing input").remove();
      $(".editing").removeClass("editing");
      $(document).off("mousedown.cellEdit");
    };
  }, []);

  const toOptions = (rows) =>
    (rows || []).map((row) => ({ id: row[0], name: row[1] }));

  // Fetch customer, machine, fabric and construction masters
  const fetchMastersData = async () => {
    try {
      const [customers, machines, fabrics, constructions, shades] = await Promise.all([
        fetch(`${API_URL}/getMasters?type=customer`).then((r) => r.json()),
        fetch(`${API_URL}/getMasters?type=machine`).then((r) => r.json()),
        fetch(`${API_URL}/getMasters?type=fabric`).then((r) => r.json()),
        fetch(`${API_URL}/getMasters?type=construction`).then((r) => r.json()),
        fetch(`${API_URL}/getFilterMasters?type=shade`).then((r) => r.json()),
      ]);

      setOptions((o) => ({
        ...o,
        customers: toOptions(customers),
        machines: toOptions(machines),
        fabrics: toOptions(fabrics),
        shades: toOptions(shades),
        constructions: toOptions(constructions),
      }));
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchMastersData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch fabric, shade, construction when customer changes
  useEffect(() => {
    if (!filters.customer) {
      return;
    }
    const fetchDependent = async () => {
      try {
        const params = `customer=${encodeURIComponent(filters.customer)}&fromDate=${encodeURIComponent(filters.fromDate)}&toDate=${encodeURIComponent(filters.toDate)}`;
        const [fabrics, shades, constructions] = await Promise.all([
          fetch(`${API_URL}/getFilterMasters?type=fabric&${params}`).then((r) => r.json()),
          fetch(`${API_URL}/getFilterMasters?type=shade&${params}`).then((r) => r.json()),
          fetch(`${API_URL}/getFilterMasters?type=construction&${params}`).then((r) => r.json()),
        ]);
        setOptions((o) => ({
          ...o,
          fabrics: toOptions(fabrics),
          shades: toOptions(shades),
          constructions: toOptions(constructions),
        }));
      } catch (e) {
        console.error(e);
      }
    };
    fetchDependent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.customer]);

  // Handle filter change (do not reload table)
  const handleFilterChange = (name, value) => {
    if (name === "customer") {
      setFilters((f) => ({ ...f, fabric: "", shade: "", construction: "", customer: value }));
      if (!value) fetchMastersData();
    } else {
      setFilters((f) => ({ ...f, [name]: value }));
    }
  };

  const handleSubmitFilters = () => {
    submittedFiltersRef.current = filters;
    if (table.current && table.current.dt) {
      table.current.dt().ajax.reload();
    }
  };

  const handleResetFilters = () => {
    setFilters(emptyFilters);
    submittedFiltersRef.current = emptyFilters;
    fetchMastersData();
    if (table.current && table.current.dt) {
      table.current.dt().ajax.reload();
    }
  };

  const [searchState, setSearchState] = useState("");
  if (!isAuthenticated) {
    return null;
    // navigate('/login');  // Avoid rendering profile if the user is not authenticated
  }

  const PrintHandle = (event) => {
    event.preventDefault();
    if (!canPrintBatch) {
      return;
    }

    let api = table.current.dt();
    let selectedRows = api.rows({ selected: true }).data();
    console.log(selectedRows);
    const printableContent = `
      <html>
        <head>
          <style>
            body {
              font-family: Arial, sans-serif;
              margin: 20px;
              line-height: 1.6;
            }
            table {
              width: 100%;
              border-collapse: collapse;
            }
            table, th, td {
              border: 1px solid black;
            }
            th, td {
              padding: 10px;
              text-align: left;
            }
            th {
              background-color: #f2f2f2;
            }
            h1 {
              text-align: center;
            }
          </style>
        </head>
        <body>
          <h1>Batches</h1>
          <table>
            <thead>
              <tr>
                <th>Batch.No</th>
                      <th>Date</th>
                      <th>Sale Order No</th>
                      <th>Inward No</th>                      
                      <th>Cust Dc</th>
                      <th>Machine</th>
                      <th>Customer</th>
                      <th>Shade</th>
                      <th>Labdip Code</th>
                      <th>Fabric</th>                      
                      <th>Construction</th>
                      <th>Weight</th>
                      <th>GMeter</th>   
                      <th>Width</th>                
                      <th>GLM</th>
                      <th>AGLM</th>
                      <th>Process</th>
                      <th>Finishing</th>
              </tr>
            </thead>
            <tbody>
              ${selectedRows
                .map(
                  (row) => `
                    <tr>
                      <td>${row[0]}</td>
                      <td>${row[1]}</td>
                      <td>${row[2]}</td>
                      <td>${row[3]}</td>
                      <td>${row[4]}</td>
                      <td>${row[5]}</td>
                      <td>${row[6]}</td>
                      <td>${row[7]}</td>
                      <td>${row[8]}</td>
                      <td>${row[9]}</td>
                      <td>${row[10]}</td>
                      <td>${row[11]}</td>
                      <td>${row[12]}</td>
                      <td>${row[13]}</td>
                      <td>${row[14]}</td>
                      <td>${row[15]}</td>
                      <td>${row[16]}</td>
                      <td>${row[17]}</td>
                    </tr>
                  `,
                )
                .join("")}
            </tbody>
          </table>
        </body>
      </html>
    `;

    const newWindow = window.open("", "_blank");
    newWindow.document.write(`<pre>${printableContent}</pre>`);
    newWindow.print();
    //setSelectedData(dataArr);
    //console.log(dataArr);
  };

  // rows sent to a supplier (active = "ow") stay in the list but can't be completed / deleted / sent again
  const isOutwardRow = (row) => /data-active="ow"/.test(String(row[4]));
  const selectedOutwardRows = () =>
    table.current.dt().rows({ selected: true }).data().toArray().filter(isOutwardRow);

  const deleteHandle = (event) => {
    event.preventDefault();
    if (selectedOutwardRows().length) {
      alert("Batch is at the supplier (outward). Inward it from the Outward page first");
      return;
    }
    if (window.confirm("Delete this item?")) {
      let api = table.current.dt();
      let rows = api.rows({ selected: true }).data().toArray();
      let dataArr = [];
      rows.map((value) => dataArr.push(value));
      axios
        .post(`${API_URL}/deleteBatch`, dataArr)
        .then(function (response) {
          console.log(response);
        })
        .catch(function (error) {
          console.log(error);
        });
      console.log(dataArr);
      api.rows({ selected: true }).remove().draw();
    }
  };

  const completeHandle = (event) => {
    event.preventDefault();
    if (!canCompleteBatch) {
      alert("You do not have permission to complete batches");
      return;
    }
    if (selectedOutwardRows().length) {
      alert("Batch is at the supplier (outward). Inward it from the Outward page");
      return;
    }
    if (window.confirm("Complete this batch?")) {
      let api = table.current.dt();
      let rows = api.rows({ selected: true }).data().toArray();
      let dataArr = [];
      let dataArr1 = [];
      rows.map((value) => dataArr.push(value));

      const match = dataArr[0][4].match(/data-pide="([^"]*)"/);
      const value = match ? match[1] : null;
      dataArr1.push(value);

      if (dataArr.length === 0) {
        alert("Select batch for complete");
      } else if (dataArr.length > 1) {
        alert("Not allowed multiple plans for complete batch");
      } else {
        axios
          .post(`${API_URL}/completeBatch`, dataArr1)
          .then(function (response) {
            alert("Batch Completed");
            api.rows({ selected: true }).remove().draw();
          })
          .catch(function (error) {
            alert("Please generate MRS before complete this batch!");
          });
      }
    }
  };

  const handleColumnChange = (e) => {
    setSearchState(e.target.value);
  };

  const outwardHandle = async (event) => {
    event.preventDefault();
    const rows = table.current.dt().rows({ selected: true }).data().toArray();
    if (rows.length === 0) {
      alert("Select batch for outward");
      return;
    }
    if (rows.some(isOutwardRow)) {
      alert("Selected batch is already at the supplier (outward)");
      return;
    }
    const pides = [];
    const batchNos = [];
    rows.forEach((row) => {
      const match = String(row[4]).match(/data-pide="([^"]*)"/);
      if (match) pides.push(match[1]);
      // batch no column is a link - read its text
      const cell = document.createElement("div");
      cell.innerHTML = row[0];
      const no = (cell.textContent || "").trim();
      if (no && !batchNos.includes(no)) batchNos.push(no);
    });
    setOutward({ ...emptyOutward, pides, batchNos });
    setShowOutward(true);
    try {
      const response = await axios.get(`${API_URL}/getSuppliers`);
      setSuppliers(Array.isArray(response.data) ? response.data : []);
    } catch (error) {
      console.log(error);
      alert("Could not load the suppliers");
    }
  };

  const saveOutward = async () => {
    if (!outward.supplier_id) {
      alert("Select the supplier");
      return;
    }
    if (!outward.type) {
      alert("Select the type of job");
      return;
    }
    if (savingOutward) return;
    try {
      setSavingOutward(true);
      await axios.post(`${API_URL}/markOutward`, {
        pides: outward.pides,
        supplier_id: outward.supplier_id,
        type: outward.type,
        user: user.user,
      });
      setShowOutward(false);
      alert("Outward saved");
      // outward batches leave this list (they are listed on the Outward page)
      table.current.dt().ajax.reload(null, false);
    } catch (error) {
      console.log(error);
      alert(error?.response?.data?.message || "Outward could not be saved");
    } finally {
      setSavingOutward(false);
    }
  };

  const handleCellEdit = (cell) => {
    // Check if user has permission to edit
    if (!canEditBatch) {
      alert("You do not have permission to edit this data");
      return;
    }

    // Clear any existing edit state
    $(".editing input").trigger("blur");
    $(".editing").removeClass("editing");

    const $cell = $(cell);
    const api = table.current.dt();

    // Get cell data and position
    const cellData = api.cell(cell).data();
    const currentValue = cellData || $cell.text();
    const cellIndex = api.cell(cell).index();

    if (!cellIndex) return;
    const columnIdx = cellIndex.column;
    const rowIdx = cellIndex.row;

    // Only allow editing for Weight (11) and GMeter (12) columns
    if (columnIdx !== 11 && columnIdx !== 12) return;

    // Get the row data before editing
    const rowData = api.row(rowIdx).data();
    if (!rowData || !rowData[0]) return;
    //const batchId = rowData[4];
    const match = rowData[4].match(/data-pide="([^"]*)"/);
    const batchId = match ? match[1] : null;

    // Store original content
    const originalContent = $cell.html();

    // Create input element
    const $input = $('<input type="text">')
      .val(currentValue)
      .addClass("form-control")
      .css({
        width: "100%",
        height: "100%",
        padding: "5px",
        boxSizing: "border-box",
        border: "1px solid #007bff",
      });

    // Replace cell content with input
    $cell.html($input).addClass("editing");
    $input.focus().select();

    // Function to restore original state
    const restoreOriginal = () => {
      // Remove all event handlers first
      $input.off("keydown mousedown blur");
      $(document).off("mousedown.cellEdit");

      // Remove editing class and restore original content
      $cell.removeClass("editing");
      $cell.empty().html(originalContent);

      // Cleanup any floating input elements
      $(".editing input").remove();
      $(".editing").removeClass("editing");
    };

    // Function to save changes
    const saveChanges = async () => {
      const newValue = $input.val().trim();

      if (newValue === currentValue) {
        restoreOriginal();
        return;
      }

      try {
        await axios.post(`${API_URL}/updateBatch`, {
          batchId: batchId,
          columnIndex: columnIdx,
          oldValue: currentValue,
          newValue: newValue,
          columnName: api.settings()[0].aoColumns[columnIdx].data,
        });

        // Update DataTable
        const updatedData = [...rowData];
        updatedData[columnIdx] = newValue;
        api.row(rowIdx).data(updatedData);
        api.draw(false);

        // Cleanup
        restoreOriginal();
      } catch (error) {
        console.error("Update failed:", error);
        alert("Failed to update data");
        restoreOriginal();
      }
    };

    // Handle clicks outside the editing cell
    const handleOutsideClick = function (e) {
      if (!$(e.target).closest($cell).length && !$(e.target).is($input)) {
        e.preventDefault();
        e.stopPropagation();
        restoreOriginal();
      }
    };

    // Delay binding the document click handler
    setTimeout(() => {
      $(document).on("mousedown.cellEdit", handleOutsideClick);
    }, 0);

    // Handle input events
    $input
      .on("keydown.cellEdit", function (e) {
        e.stopPropagation();

        if (e.key === "Enter") {
          e.preventDefault();
          saveChanges();
        } else if (e.key === "Escape") {
          e.preventDefault();
          restoreOriginal();
        }
      })
      .on("mousedown.cellEdit", function (e) {
        e.stopPropagation();
        e.preventDefault();
      })
      .on("dblclick.cellEdit", function (e) {
        e.stopPropagation();
        e.preventDefault();
      })
      .on("click.cellEdit", function (e) {
        e.stopPropagation();
        e.preventDefault();
      })
      .on("blur.cellEdit", function (e) {
        // Only handle blur if we're not clicking inside the cell
        if (!$(e.relatedTarget).closest($cell).length) {
          // Small delay to allow other events to process
          setTimeout(() => {
            if ($cell.hasClass("editing")) {
              restoreOriginal();
            }
          }, 50);
        }
      });
  };

  const updateBatchData = (rowData, columnIndex, newValue) => {
    console.log("Updating batch data:", rowData, columnIndex, newValue);
    //const batchId = rowData[4]; // Assuming first column is batch ID
    const match = rowData[4].match(/data-pide="([^"]*)"/);
    const batchId = match ? match[1] : null;
    const oldValue = rowData[columnIndex]; // Get the current value before update
    const api = table.current.dt();
    const columnName = api.settings()[0].aoColumns[columnIndex].data;

    const updateData = {
      batchId: batchId,
      columnIndex: columnIndex,
      oldValue: oldValue,
      newValue: newValue,
      columnName: columnName,
    };

    axios
      .post(`${API_URL}/updateBatch`, updateData)
      .then(function (response) {
        console.log("Update successful:", response);
        // Refresh the table data
        const api = table.current.dt();
        api.ajax.reload(null, false);
      })
      .catch(function (error) {
        console.error("Update failed:", error);
        alert("Failed to update data. Please try again.");
      });
  };

  const ExportHandle = (event) => {
    event.preventDefault();
    let api = table.current.dt();
    let selectedRows = api.rows({ selected: true }).data();
    console.log(selectedRows);

    let csv = [];
    let bdata = [];

    bdata = [];
    bdata.push("Batch No");
    bdata.push("Batch Date");
    bdata.push("Sale Order No");
    bdata.push("Inward No");
    bdata.push("Cust Dc");
    bdata.push("Machine");
    bdata.push("Customer");
    bdata.push("Shade");
    bdata.push("Labdip Code");
    bdata.push("Fabric");
    bdata.push("Construction");
    bdata.push(" Weight");
    bdata.push(" Meter");
    bdata.push(" Width");
    bdata.push("GLM");
    bdata.push("AGLM");
    bdata.push("Process");
    bdata.push("Finishing");
    csv.push(bdata.join(","));

    const rt = selectedRows.map((row) => {
      let rowData = [];
      const match = row[0].match(/>(.*?)</);
      const batchid = match ? match[1] : null;

      const match1 = row[6].match(/>(.*?)</);
      const customer = match1 ? match1[1] : null;

      const match2 = row[4].match(/>(.*?)</);
      const custdc = match2 ? match2[1] : null;

      rowData.push(batchid);
      rowData.push(row[1]);
      rowData.push(row[2]);
      rowData.push(row[3]);
      rowData.push(custdc);
      rowData.push(row[5]);
      rowData.push(customer);
      rowData.push(row[7]);
      rowData.push(row[8]);
      rowData.push(row[9]);
      rowData.push(row[10]);
      rowData.push(row[11]);
      rowData.push(row[12]);
      rowData.push(row[13]);
      rowData.push(row[14]);
      rowData.push(row[15]);
      rowData.push(row[16]);
      rowData.push(row[17]);
      csv.push(rowData.join(","));
      return true;
    });

    console.log(rt);

    let csvFile = new Blob([csv.join("\n")], { type: "text/csv" });
    let link = document.createElement("a");
    link.href = URL.createObjectURL(csvFile);
    link.download = `batch_data.csv`;
    link.click();
  };

  return (
    <div className="main-content">
      <Container fluid className="relative">
        <Row className="mb-6">
          <div className="col-10 col-sm-10">
            <h1 className="text-2xl font-bold text-gray-800">Batch</h1>
            <p className="text-gray-600">Welcome, {user.user}!</p>
          </div>
        </Row>

        {/* Filter Row */}
        <div className="row mb-3">
          <div className="col-md-2">
            <Form.Group>
              <Form.Label>From Date</Form.Label>
              <Form.Control
                type="date"
                value={filters.fromDate}
                onChange={(e) => handleFilterChange("fromDate", e.target.value)}
              />
            </Form.Group>
          </div>
          <div className="col-md-2">
            <Form.Group>
              <Form.Label>To Date</Form.Label>
              <Form.Control
                type="date"
                value={filters.toDate}
                onChange={(e) => handleFilterChange("toDate", e.target.value)}
              />
            </Form.Group>
          </div>
        </div>
        <div className="row mb-3">
          {[
            ["customer", "Customer", options.customers],
            ["machine", "Machine", options.machines],
            ["fabric", "Fabric", options.fabrics],
            ["shade", "Shade", options.shades],
            ["construction", "Construction", options.constructions],
          ].map(([name, label, opts]) => (
            <div className="col-md-2" key={name}>
              <Form.Group>
                <Form.Label>{label}</Form.Label>
                <Form.Select
                  value={filters[name]}
                  onChange={(e) => handleFilterChange(name, e.target.value)}
                >
                  <option value="">All</option>
                  {opts.map((opt) => (
                    <option key={opt.id || opt.name} value={opt.name}>
                      {opt.name}
                    </option>
                  ))}
                </Form.Select>
              </Form.Group>
            </div>
          ))}
        </div>
        <div className="col-md-2 mb-5">
          <button className="btn btn-primary mr-3" onClick={handleSubmitFilters}>
            Submit
          </button>
          <button className="btn btn-secondary mr-3" onClick={handleResetFilters}>
            Reset
          </button>
        </div>

        <div className="flex justify-end mb-4">
          <div className="col-2 col-sm-2">
            <Dropdown className="">
              <Dropdown.Toggle
                variant="primary"
                id="dropdown-basic"
                className="bg-blue-600 hover:bg-blue-700 transition-colors duration-200"
              >
                Actions
              </Dropdown.Toggle>

              <Dropdown.Menu className="mt-2">
                {canAccess(PERMISSIONS.BATCH_CREATE) && (
                  <Dropdown.Item href="/planning">Create batch</Dropdown.Item>
                )}

                {canPrintBatch && (
                  <Dropdown.Item href="#" onClick={PrintHandle}>
                    Print
                  </Dropdown.Item>
                )}

                {canAccess(PERMISSIONS.BATCH_EXPORT) && (
                  <Dropdown.Item href="#" onClick={ExportHandle}>
                    Export
                  </Dropdown.Item>
                )}

                {canAccess(PERMISSIONS.BATCH_DELETE) && (
                  <Dropdown.Item href="#" onClick={deleteHandle}>
                    Delete
                  </Dropdown.Item>
                )}

                {canCompleteBatch && (
                  <Dropdown.Item href="#" onClick={completeHandle}>
                    Complete
                  </Dropdown.Item>
                )}

                {canOutward && (
                  <Dropdown.Item href="#" onClick={outwardHandle}>
                    Outward
                  </Dropdown.Item>
                )}
              </Dropdown.Menu>
            </Dropdown>
          </div>
          <div className="ml-auto w-1/5">
            <Form.Select
              className="w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 tsearch"
              value={searchState}
              onChange={handleColumnChange}
            >
              <option value="batchid">Batch No</option>
              <option value="greyid">Grey Entry No</option>
              <option value="customer">Customer</option>
            </Form.Select>
          </div>
        </div>

        <div className="overflow-hidden rounded-lg border border-gray-200 relative bg-white">
          <DataTable
            ref={table}
            options={{
              drawCallback: function (settings) {
                const api = this.api();
                const $body = $(api.table().body());

                // Remove any existing handlers
                $body.off("dblclick mousedown");

                // Prevent single clicks from interfering
                $body.on("mousedown", "td", function (e) {
                  if (e.detail === 1) {
                    e.stopPropagation();
                  }
                });

                // Handle double-click only for Weight and GMeter columns
                $body.on("dblclick", "td", function (e) {
                  if (!canEditBatch) {
                    return; // Silently ignore if user doesn't have permission
                  }

                  const cell = api.cell(this);
                  const columnIdx = cell.index().column;
                  if (columnIdx !== 11 && columnIdx !== 12) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (!$(this).hasClass("editing")) {
                    handleCellEdit(this);
                  }
                });
              },
              scrollX: true,
              scrollY: "60vh",
              scrollCollapse: true,
              fixedColumns: {
                left: 2,
              },
              altEditor: true,
              onEditRow: function (datatable, rowdata, success, error) {
                const api = datatable.dt();
                //const batchId = rowdata[4];
                const match = rowdata[4].match(/data-pide="([^"]*)"/);
                const batchId = match ? match[1] : null;
                console.log("Editing row:", rowdata);

                axios
                  .post(`${API_URL}/updateBatch`, {
                    batchId: batchId,
                    rowData: rowdata,
                  })
                  .then(function (response) {
                    success(response);
                    api.ajax.reload();
                  })
                  .catch(function (error) {
                    error(error);
                    alert("Failed to update data");
                  });
              },
              editable: {
                enable: true,
                mode: "inline",
                submit: "blur",
                onBlur: true,
              },
              order: [[0, "desc"]],
              paging: true,
              processing: true,
              serverSide: true,
              select: { style: "multi" },
              // rows at the supplier (outward) are shown in a different colour
              createdRow: (tr, data) => {
                if (isOutwardRow(data)) {
                  tr.classList.add("batch-outward-row");
                  const t = String(data[4]).match(/data-type="([^"]*)"/);
                  tr.title = `At supplier - outward${t && t[1] ? ` (${t[1]})` : ""}`;
                }
              },
              keys: true,
              editor: true,
              cellEdit: {
                enable: true,
                mode: "click",
                blurToSave: true,
                beforeSave: (oldValue, newValue, row, column) => {
                  // Don't update if value hasn't changed
                  if (oldValue === newValue) return;

                  // Don't allow empty values
                  if (newValue.trim() === "") {
                    alert("Empty values are not allowed");
                    return false;
                  }

                  updateBatchData(row.data(), column.index(), newValue);
                },
              },
              ajax: {
                url: `${API_URL}/batches1`,
                type: "POST",
                data: function (d) {
                  d.searchcol = $(".tsearch").val();
                  d.user = user.user;
                  // Use submitted filters from ref
                  const f = submittedFiltersRef.current;
                  d.fromDate = f.fromDate || "";
                  d.toDate = f.toDate || "";
                  d.customer = f.customer || "";
                  d.machine = f.machine || "";
                  d.fabric = f.fabric || "";
                  d.shade = f.shade || "";
                  d.construction = f.construction || "";
                  if (d.length === -1) {
                    d.length = 25;
                  }
                  return d;
                },
              },
              pageLength: 25,
              lengthMenu: [10, 25, 50, 100, 200],
              columns: [
                {
                  className: "",
                  data: "0",
                  defaultContent: "",
                  editable: false, // Batch ID should not be editable
                },
                { data: "1" },
                { data: "2" },
                { data: "3" },
                { data: "4" },
                { data: "5" },
                { data: "6" },
                { data: "7" },
                { data: "8" },
                { data: "9" },
                { data: "10" },
                {
                  data: "11",
                  className: "editable-cell",
                  createdCell: function (td, cellData, rowData, row, col) {
                    $(td).css("background-color", "#f8f9fa");
                  },
                },
                {
                  data: "12",
                  className: "editable-cell",
                  createdCell: function (td, cellData, rowData, row, col) {
                    $(td).css("background-color", "#f8f9fa");
                  },
                },
                { data: "13" },
                { data: "14" },
                { data: "15" },
                { data: "16" },
                { data: "17" },
              ],
              dom: '<"flex items-center justify-between mb-4"l<"ml-2"f>>rtip',
              language: {
                search: "Search:",
                lengthMenu: "Show _MENU_ entries",
                info: "Showing _START_ to _END_ of _TOTAL_ entries",
                paginate: {
                  first: "First",
                  last: "Last",
                  next: "Next",
                  previous: "Previous",
                },
              },
              className: "w-full text-sm text-left text-gray-500",
              containerClassName: "relative z-10",
            }}
          >
            <thead className="text-xs text-gray-700 uppercase bg-gray-50">
              <tr>
                <th className="px-6 py-3">Batch.No</th>
                <th className="px-6 py-3">Batch Date</th>
                <th className="px-6 py-3">Sale Order.No</th>
                <th className="px-6 py-3">Inward No</th>
                <th className="px-6 py-3">Cust Dc</th>
                <th className="px-6 py-3">Machine</th>
                <th className="px-6 py-3">Customer</th>
                <th className="px-6 py-3">Shade</th>
                <th className="px-6 py-3">Labdip Code</th>
                <th className="px-6 py-3">Fabric</th>
                <th className="px-6 py-3">Construction</th>
                <th className="px-6 py-3">Weight</th>
                <th className="px-6 py-3">GMeter</th>
                <th className="px-6 py-3">Width</th>
                <th className="px-6 py-3">GLM</th>
                <th className="px-6 py-3">AGLM</th>
                <th className="px-6 py-3">Process</th>
                <th className="px-6 py-3">Finishing</th>
              </tr>
            </thead>
          </DataTable>
        </div>

        {/* Outward - batch goes to a supplier for job work */}
        <Modal show={showOutward} onHide={() => setShowOutward(false)}>
          <Modal.Header closeButton className="bg-gray-50 border-b border-gray-200">
            <Modal.Title className="text-xl font-semibold text-gray-800">
              Outward
            </Modal.Title>
          </Modal.Header>
          <Modal.Body className="p-4">
            <p className="text-gray-600 mb-3">
              Batch No: <b>{outward.batchNos.join(", ")}</b>
            </p>
            <Form.Group className="mb-3">
              <Form.Label>Supplier</Form.Label>
              <Form.Select
                value={outward.supplier_id}
                onChange={(e) =>
                  setOutward((o) => ({ ...o, supplier_id: e.target.value }))
                }
              >
                <option value="">Select supplier</option>
                {suppliers.map((s) => (
                  <option key={s.ide} value={s.ide}>
                    {s.name}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>
            <Form.Group className="mb-2">
              <Form.Label>Type of Job</Form.Label>
              <Form.Select
                value={outward.type}
                onChange={(e) =>
                  setOutward((o) => ({ ...o, type: e.target.value }))
                }
              >
                <option value="">Select type</option>
                <option value="Dyeing">Dyeing</option>
                <option value="Washing">Washing</option>
                <option value="RFD">RFD</option>
                <option value="Crinkle">Crinkle</option>
                <option value="Singeing">Singeing</option>
              </Form.Select>
            </Form.Group>
          </Modal.Body>
          <Modal.Footer className="bg-gray-50 border-t border-gray-200">
            <Button variant="secondary" onClick={() => setShowOutward(false)}>
              Close
            </Button>
            <Button variant="primary" onClick={saveOutward} disabled={savingOutward}>
              {savingOutward ? "Saving..." : "Save"}
            </Button>
          </Modal.Footer>
        </Modal>
      </Container>
    </div>
  );
}

export default Batch;
