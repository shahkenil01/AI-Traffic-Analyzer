import { VehicleData } from '../types';

export const exportToCsv = (data: VehicleData[], filename: string): void => {
  if (data.length === 0) {
    console.warn("No data to export.");
    return;
  }

  const headers = 'frame,timestamp,cameraId,vehicleType,plateNumber';
  const rows = data.map(row => 
    [row.frame, row.timestamp, row.cameraId, row.vehicleType, row.plateNumber]
      .map(value => `"${value}"`)
      .join(',')
  );

  const csvContent = [headers, ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  
  if (link.href) {
    URL.revokeObjectURL(link.href);
  }

  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}.csv`);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};