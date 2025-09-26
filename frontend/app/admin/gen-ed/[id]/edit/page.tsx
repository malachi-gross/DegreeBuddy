'use client';

import { useParams } from 'next/navigation';
import GenEdCategoryForm from '../../../components/GenEdCategoryForm';

export default function EditGenEdCategoryPage() {
  const params = useParams();
  const categoryId = parseInt(params.id as string);

  if (isNaN(categoryId)) {
    return (
      <div className="p-6">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <h3 className="font-medium text-red-800">Invalid Category ID</h3>
          <p className="text-sm text-red-600">The category ID must be a valid number.</p>
        </div>
      </div>
    );
  }

  return <GenEdCategoryForm mode="edit" categoryId={categoryId} />;
}