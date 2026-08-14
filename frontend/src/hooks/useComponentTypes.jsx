import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from './useApi';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';


export const useComponentTypes = () => {
  const { callApi } = useApi();
  const queryClient = useQueryClient();

  // 1. FETCH ALL TYPES
  const { data: types, isLoading, isError } = useQuery({
    queryKey: ['component_types'],
    queryFn: () => callApi('/component-types/'),
  });

  // 2. CREATE NEW TYPE
  const createMutation = useMutation({
    mutationFn: (newType) => callApi('/component-types/', {
      method: 'POST',
      body: JSON.stringify(newType),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['component_types'] }),
  });

  // 3. UPDATE EXISTING TYPE
  const updateMutation = useMutation({
    mutationFn: (updatedType) => callApi(`/component-types/${updatedType.id}`, {
      method: 'PUT',
      body: JSON.stringify(updatedType),
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['component_types'] }),
  });

  // 4. DELETE TYPE
  const deleteMutation = useMutation({
    mutationFn: (id) => callApi(`/component-types/${id}`, {
      method: 'DELETE',
    }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['component_types'] }),
  });

  return {
    types,
    isLoading,
    isError,
    createType: createMutation.mutateAsync,
    updateType: updateMutation.mutateAsync,
    deleteType: deleteMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
    isCreating: createMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
};
