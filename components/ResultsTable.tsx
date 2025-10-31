import React from 'react';
import { VehicleData } from '../types';
import { SpinnerIcon } from './Icons';

interface ResultsTableProps {
  data: VehicleData[];
  isProcessing: boolean;
}

export const ResultsTable: React.FC<ResultsTableProps> = ({ data, isProcessing }) => {
  return (
    <div className="w-full max-w-5xl mx-auto mt-8 bg-gray-800 shadow-2xl rounded-lg overflow-hidden">
      <div className="px-6 py-4">
        <h2 className="text-xl font-bold text-white">Analysis Results</h2>
      </div>
      <div className="overflow-x-auto">
        <div className="min-h-[200px]">
          <table className="w-full text-sm text-left text-gray-300">
            <thead className="text-xs text-gray-400 uppercase bg-gray-700">
              <tr>
                <th scope="col" className="px-6 py-3">Frame</th>
                <th scope="col" className="px-6 py-3">Timestamp</th>
                <th scope="col" className="px-6 py-3">Camera ID</th>
                <th scope="col" className="px-6 py-3">Vehicle Type</th>
                <th scope="col" className="px-6 py-3">Plate Number</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item, index) => (
                <tr key={index} className="bg-gray-800 border-b border-gray-700 hover:bg-gray-600 transition-colors">
                  <td className="px-6 py-4">{item.frame}</td>
                  <td className="px-6 py-4">{item.timestamp}</td>
                  <td className="px-6 py-4 font-mono text-yellow-400">{item.cameraId}</td>
                  <td className="px-6 py-4 capitalize">{item.vehicleType}</td>
                  <td className="px-6 py-4 font-mono text-cyan-400">{item.plateNumber}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {isProcessing && (
          <div className="absolute inset-0 bg-gray-800 bg-opacity-75 flex flex-col items-center justify-center">
            <SpinnerIcon className="w-8 h-8 text-blue-500" />
            <p className="mt-2 text-white">Analyzing, please wait...</p>
          </div>
        )}
        {!isProcessing && data.length === 0 && (
          <div className="text-center py-10 text-gray-500">
            <p>No data to display. Choose a mode and start analysis to see results.</p>
          </div>
        )}
      </div>
    </div>
  );
};