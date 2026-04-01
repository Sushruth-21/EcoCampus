import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import 'jspdf-autotable';

export const exportData = {
  toJSON: (data: any, fileName: string) => {
    const jsonString = `data:text/json;chatset=utf-8,${encodeURIComponent(
      JSON.stringify(data, null, 2)
    )}`;
    const link = document.createElement("a");
    link.href = jsonString;
    link.download = `${fileName}.json`;
    link.click();
  },

  toExcel: (data: any[] | { [sheetName: string]: any[] }, fileName: string) => {
    const workbook = XLSX.utils.book_new();
    if (Array.isArray(data)) {
      const worksheet = XLSX.utils.json_to_sheet(data);
      XLSX.utils.book_append_sheet(workbook, worksheet, "Sheet1");
    } else {
      Object.entries(data).forEach(([sheetName, sheetData]) => {
        const worksheet = XLSX.utils.json_to_sheet(sheetData);
        XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
      });
    }
    XLSX.writeFile(workbook, `${fileName}.xlsx`);
  },

  toPDF: (data: any[], fileName: string, title: string) => {
    const doc = new jsPDF();
    doc.text(title, 14, 15);
    
    if (data.length > 0) {
      const headers = Object.keys(data[0]);
      const body = data.map(item => headers.map(header => item[header]));
      
      (doc as any).autoTable({
        head: [headers],
        body: body,
        startY: 20,
      });
    }
    
    doc.save(`${fileName}.pdf`);
  }
};
