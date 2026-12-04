import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * The preparation sections this trip did not ask for, behind one entry.
 *
 * 「我在自己國家旅行 沒有勾選航班 那就不用出現」, and 「租車也是」 — a trip with
 * no plane in it should not carry a 還是要填航班資訊 row, nor the rental one
 * beside it. Those stubs were this file's predecessor: one per section, always
 * drawn, each one a line of furniture for something the traveller already said
 * they are not doing.
 *
 * They are not deleted, which is the whole reason this component exists rather
 * than an `if`. 松山→澎湖 is a domestic flight, and somebody who picked 火車 in
 * March can book a plane in April — deleting the section would leave them with
 * nowhere to put a flight number. So: nothing is drawn per section, and ONE
 * 新增資訊 entry holds whatever this trip left out. Two rows of furniture
 * become one, and it reads as an offer rather than as an unfinished task.
 *
 * Opened state is local and per-mount, deliberately. The Founder's two options
 * were 「hide it」 and 「store a hidden flag per trip」; a stored flag is a new
 * persisted field, a sync concern and another thing to get wrong on a trip
 * nobody has opened yet. Opening a form once is not a fact about the trip.
 */
export interface OptionalPlanSection {
  /** Stable key — also the testid suffix. */
  key: string;
  /** Translated section name, shown in the chooser. */
  label: string;
  /** The real form, rendered once the traveller asks for it. */
  node: React.ReactNode;
}

const OptionalPlanSections: React.FC<{ sections: OptionalPlanSection[] }> = ({ sections }) => {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);

  const remaining = sections.filter(section => !opened.includes(section.key));

  if (sections.length === 0) return null;

  return (
    <>
      {sections
        .filter(section => opened.includes(section.key))
        .map(section => <React.Fragment key={section.key}>{section.node}</React.Fragment>)}

      {remaining.length > 0 && (
        choosing ? (
          <div
            data-testid="optional-plan-chooser"
            className="flex flex-col gap-2 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm"
          >
            {remaining.map(section => (
              <button
                key={section.key}
                type="button"
                data-testid={`optional-plan-add-${section.key}`}
                onClick={() => {
                  setOpened(current => [...current, section.key]);
                  setChoosing(false);
                }}
                className="min-h-11 w-full rounded-xl bg-slate-50 px-4 text-xs font-black text-slate-600"
              >
                {section.label}
              </button>
            ))}
          </div>
        ) : (
          <button
            type="button"
            data-testid="optional-plan-entry"
            onClick={() => setChoosing(true)}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-slate-100 bg-white px-4 text-xs font-black text-slate-500 shadow-sm"
          >
            <Plus size={14} />
            {t('plan.addDetails')}
          </button>
        )
      )}
    </>
  );
};

export default OptionalPlanSections;
