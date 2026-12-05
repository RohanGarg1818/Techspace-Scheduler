ALTER TABLE meetings ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'members';

ALTER TABLE meetings ADD CONSTRAINT chk_meetings_audience 
  CHECK (audience IN ('ob_only', 'leads_only', 'members', 'team_specific'));

CREATE INDEX IF NOT EXISTS idx_meetings_audience ON meetings(audience);

ALTER TABLE tentative_meetings ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'members';

ALTER TABLE tentative_meetings ADD CONSTRAINT chk_tentative_meetings_audience 
  CHECK (audience IN ('ob_only', 'leads_only', 'members', 'team_specific'));

CREATE INDEX IF NOT EXISTS idx_tentative_meetings_audience ON tentative_meetings(audience);
