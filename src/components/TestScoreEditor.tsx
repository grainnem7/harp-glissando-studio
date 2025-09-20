import React from 'react';

const TestScoreEditor: React.FC = () => {
  return (
    <div style={{
      width: '100%',
      height: '100%',
      minHeight: '500px',
      background: 'white',
      color: 'black',
      padding: '20px',
      boxSizing: 'border-box'
    }}>
      <h1 style={{ color: 'black', fontSize: '24px' }}>Score Editor Test</h1>
      <p style={{ color: 'black' }}>If you can see this, the component is rendering!</p>

      <div style={{ marginTop: '20px' }}>
        <button style={{
          padding: '10px 20px',
          background: '#007bff',
          color: 'white',
          border: 'none',
          borderRadius: '4px',
          cursor: 'pointer'
        }}>
          Test Button
        </button>
      </div>

      <svg width="400" height="200" style={{ border: '1px solid #ccc', marginTop: '20px', display: 'block' }}>
        <rect x="0" y="0" width="400" height="200" fill="#f0f0f0" />
        <text x="200" y="100" textAnchor="middle" fontSize="18" fill="black">
          SVG Test
        </text>
        <line x1="50" y1="50" x2="350" y2="50" stroke="black" strokeWidth="2" />
        <line x1="50" y1="70" x2="350" y2="70" stroke="black" strokeWidth="2" />
        <line x1="50" y1="90" x2="350" y2="90" stroke="black" strokeWidth="2" />
        <line x1="50" y1="110" x2="350" y2="110" stroke="black" strokeWidth="2" />
        <line x1="50" y1="130" x2="350" y2="130" stroke="black" strokeWidth="2" />
      </svg>
    </div>
  );
};

export default TestScoreEditor;