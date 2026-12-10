// src/components/TemplateDownloader.jsx (Version 1.3 - Complete Templates)

import React from 'react';
import { Download } from 'lucide-react';

export default function TemplateDownloader({ type }) {

    const download = () => {
        // Correct BOM for UTF-8 Encoding in Excel
        let csvContent = "\uFEFF"; 
        let fileName = '';

        if (type === 'schedule') {
            csvContent += '訓練班名稱,日期,時間,地點,教練,備註\n';
            csvContent += '精英A班,2024-09-05,16:00,學校壁球場,徐教練,請準時出席\n';
            fileName = 'schedule_template.csv';

        } else if (type === 'school_students') {
            csvContent += '姓名,班別,班號,性別,出生日期,聯絡電話,家長姓名\n';
            csvContent += '陳小明,3A,01,男,2017-05-12,98765432,陳太\n';
            csvContent += '李美玲,4B,12,女,2016-09-20,91234567,李生\n';
            fileName = 'school_students_template.csv';

        } else if (type === 'promotion') {
            csvContent += '姓名,舊班別,新班別,新班號\n';
            csvContent += '陳小明,3A,4C,08\n';
            fileName = 'class_promotion_template.csv';

        } else {
            console.error(`TemplateDownloader: 未知的範本類型 -> ${type}`);
            return;
        }

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    };

    return (
        <button 
            onClick={download}
            className="w-full sm:w-auto px-6 py-4 bg-white text-slate-600 font-bold border-2 border-slate-200 rounded-2xl hover:bg-slate-50 hover:text-blue-600 hover:border-blue-200 transition-all flex items-center justify-center gap-2 active:scale-95" 
            title={`下載 ${type} 的 CSV 範本`}>
            <Download size={18}/> 
            <span>下載範本</span>
        </button>
    );
}
