import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApi } from './useApi';
import { useToastContext } from './useToastContext';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';


export const useHardwareStore = () => {
  const { callApi } = useApi();
  const queryClient = useQueryClient();
  const { addToast } = useToastContext();

  const { data: types, isLoading: loadingTypes } = useQuery({
    queryKey: ['component_types'],
    queryFn: () => callApi('/component-types/'),
  });

  const addComponentMutation = useMutation({
    mutationFn: (payload) => callApi('/components/', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      addToast('Component logged in database.');
    },
    onError: (error) => {
      addToast(error.message, 'error');
    }
  });

  const addTypeMutation = useMutation({
    mutationFn: (payload) => callApi('/component-types/', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['component_types'] });
    },
    onError: (error) => {
      addToast(error.message, 'error');
    }
  });

  return {
    types,
    loadingTypes,
    addComponent: addComponentMutation.mutateAsync,
    isAdding: addComponentMutation.isPending,
    addType: addTypeMutation.mutateAsync
  };
};