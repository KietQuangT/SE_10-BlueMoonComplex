import { useCallback, useLayoutEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiHttpError } from '../../api/client';
import { useAppState } from '../../state/AppStateContext';

export function useEquipmentCallFailure(): (err: unknown) => boolean {
  const navigate = useNavigate();
  const { handleCallFailure } = useAppState();
  const failureRef = useRef(handleCallFailure);

  // Context refreshes should update error handling without restarting list requests.
  useLayoutEffect(() => {
    failureRef.current = handleCallFailure;
  }, [handleCallFailure]);

  return useCallback((err: unknown) => {
    if (err instanceof ApiHttpError && err.problem.code === 'PASSWORD_CHANGE_REQUIRED') {
      navigate('/profile?tab=password');
      return true;
    }
    failureRef.current(err);
    return false;
  }, [navigate]);
}
