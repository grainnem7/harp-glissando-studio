import React from 'react';

const BasicScoreEditor: React.FC = () => {
  return (
    <div style={{ padding: '20px', background: 'white', minHeight: '100vh', color: 'black' }}>
      <h1 style={{ fontSize: '24px', marginBottom: '20px' }}>
        🎼 Basic Score Editor
      </h1>

      <div style={{
        background: 'white',
        border: '2px solid #ddd',
        borderRadius: '10px',
        padding: '20px'
      }}>
        <svg width="800" height="200" viewBox="0 0 800 200">
          {/* Staff lines */}
          <g stroke="black" strokeWidth="1">
            <line x1="50" y1="60" x2="750" y2="60" />
            <line x1="50" y1="80" x2="750" y2="80" />
            <line x1="50" y1="100" x2="750" y2="100" />
            <line x1="50" y1="120" x2="750" y2="120" />
            <line x1="50" y1="140" x2="750" y2="140" />
          </g>

          {/* Bar lines */}
          <line x1="50" y1="60" x2="50" y2="140" stroke="black" strokeWidth="2" />
          <line x1="750" y1="60" x2="750" y2="140" stroke="black" strokeWidth="2" />

          {/* Clef */}
          <text x="65" y="110" fontSize="45" fill="black">𝄞</text>

          {/* Time signature */}
          <text x="120" y="85" fontSize="20" fill="black" textAnchor="middle">4</text>
          <text x="120" y="125" fontSize="20" fill="black" textAnchor="middle">4</text>
        </svg>
      </div>

      <div style={{ marginTop: '20px', color: 'black' }}>
        <p>This is a basic score editor to test if the component is rendering.</p>
      </div>
    </div>
  );
};

export default BasicScoreEditor;