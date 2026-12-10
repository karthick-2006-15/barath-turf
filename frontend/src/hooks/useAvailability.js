import { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import axios from 'axios';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const STATUS_MAP = {
  AVAILABLE: 'available',
  BOOKED: 'booked',
  BLOCKED: 'blocked',
  TEMPORARILY_RESERVED: 'reserved',
};

export function useAvailability(selectedDate) {
  const requestSeqRef = useRef(0);
  const [slots, setSlots] = useState([]);
  const [isWeekend, setIsWeekend] = useState(() => {
    const dow = selectedDate.getDay();
    return dow === 0 || dow === 6;
  });
  const [rates, setRates] = useState(null);
  const [advancePercent, setAdvancePercent] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchAvailability = useCallback(
    async (dateObj = selectedDate, { preserveError = false } = {}) => {
      const reqId = ++requestSeqRef.current;
      const dateStr = format(dateObj, 'yyyy-MM-dd');
      setLoading(true);
      if (!preserveError) setError(null);

      try {
        const res = await axios.get(`${API}/bookings/availability/${dateStr}`);
        if (reqId !== requestSeqRef.current) return null;

        const data = res.data || {};
        const apiSlots = Array.isArray(data.slots) ? data.slots : [];

        const normalized = apiSlots.map((s) => ({
          id: s.slot_id,
          slot_id: s.slot_id,
          time: s.time,
          category: s.type,
          slot: s.type,
          price: s.price,
          status: STATUS_MAP[s.status] || 'available',
          backendStatus: s.status || 'AVAILABLE',
        }));

        setSlots(normalized);
        if (typeof data.is_weekend === 'boolean') {
          setIsWeekend(data.is_weekend);
        }
        if (data.rates) {
          setRates(data.rates);
        }
        if (typeof data.advance_percent === 'number') {
          setAdvancePercent(data.advance_percent);
        }
        return normalized;
      } catch {
        if (reqId !== requestSeqRef.current) return null;
        setSlots([]);
        setError('Unable to load live slot availability from server. Please tap Refresh.');
        return null;
      } finally {
        if (reqId === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [selectedDate]
  );

  useEffect(() => {
    fetchAvailability(selectedDate);
  }, [selectedDate, fetchAvailability]);

  return {
    slots,
    isWeekend,
    rates,
    advancePercent,
    loading,
    error,
    setError,
    refresh: fetchAvailability,
  };
}
