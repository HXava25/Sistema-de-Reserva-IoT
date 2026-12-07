UPDATE assets
SET state = 'active', version = version + 1
WHERE state = 'maintenance'
  AND code IN (
    'LAB-01', 'LAB-02', 'LAB-03', 'LAB-04', 'LAB-05', 'LAB-06',
    'EQ-01', 'EQ-02', 'EQ-03', 'EQ-04', 'EQ-05', 'EQ-06', 'EQ-07',
    'EQ-08', 'EQ-09', 'EQ-10', 'EQ-11', 'EQ-12', 'EQ-13', 'EQ-14',
    'CE-01', 'CE-02', 'CE-03', 'CE-04', 'CE-05', 'CE-06', 'CE-07',
    'CE-08', 'CE-09', 'CE-10', 'CE-11', 'CE-12', 'CE-13', 'CE-14',
    'CE-15', 'CE-16', 'CE-17'
  );

UPDATE assets
SET available = 1,
    total = 1,
    details = 'Stock inicial provisional (1); confirmar físicamente.',
    version = version + 1
WHERE code = 'CE-06' AND total = 0 AND available = 0;
