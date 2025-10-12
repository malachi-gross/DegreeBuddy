import type { RequisiteNode, RequisiteRule, CourseReference } from '../../types/admin';

// Generate a unique ID for nodes
export const generateNodeId = (): string => {
  return `node_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

// Create a new course node
export const createCourseNode = (course?: CourseReference): RequisiteNode => {
  return {
    id: generateNodeId(),
    type: 'course',
    course: course || { id: '', department: '', number: '', name: '', minimumGrade: undefined }
  };
};

// Create a new group node
export const createGroupNode = (operator: 'AND' | 'OR' | 'CHOOSE_N' = 'AND', children: RequisiteNode[] = [], selectCount?: number): RequisiteNode => {
  return {
    id: generateNodeId(),
    type: 'group',
    operator,
    selectCount,
    children
  };
};

// Clone a requisite tree (deep copy)
export const cloneRequisiteTree = (node: RequisiteNode): RequisiteNode => {
  const cloned: RequisiteNode = {
    ...node,
    id: generateNodeId()
  };

  if (node.course) {
    cloned.course = { ...node.course };
  }

  if (node.children) {
    cloned.children = node.children.map(child => cloneRequisiteTree(child));
  }

  return cloned;
};

// Convert requisite tree to human-readable text
export const requisiteTreeToText = (node: RequisiteNode): string => {
  if (!node) return '';

  if (node.type === 'course') {
    if (!node.course || !node.course.department || !node.course.number) {
      return '[Course not selected]';
    }
    const courseId = `${node.course.department} ${node.course.number}`;
    if (node.course.minimumGrade) {
      return `${courseId} (${node.course.minimumGrade} or better)`;
    }
    return courseId;
  }

  if (node.type === 'group') {
    if (!node.children || node.children.length === 0) {
      return '[Empty group]';
    }

    if (node.children.length === 1) {
      return requisiteTreeToText(node.children[0]);
    }

    const operator = node.operator || 'AND';
    const childTexts = node.children.map(child => requisiteTreeToText(child));

    // Handle CHOOSE_N operator
    if (operator === 'CHOOSE_N') {
      const selectCount = node.selectCount || 1;
      const allSimpleCourses = node.children.every(child =>
        child.type === 'course' && child.course && child.course.department && child.course.number
      );

      if (allSimpleCourses) {
        return `Choose ${selectCount} from: ${childTexts.join(', ')}`;
      }

      return `Choose ${selectCount} from: (${childTexts.join('; ')})`;
    }

    // If all children are simple courses, use simple format
    const allSimpleCourses = node.children.every(child =>
      child.type === 'course' && child.course && child.course.department && child.course.number
    );

    if (allSimpleCourses) {
      return childTexts.join(` ${operator} `);
    }

    // Use parentheses for complex expressions
    const parenthesizedTexts = childTexts.map(text =>
      text.includes(' AND ') || text.includes(' OR ') || text.includes('Choose') ? `(${text})` : text
    );

    return parenthesizedTexts.join(` ${operator} `);
  }

  return '';
};

// Validate requisite tree structure
export const validateRequisiteTree = (node: RequisiteNode): { isValid: boolean; errors: string[] } => {
  const errors: string[] = [];

  const validateNode = (currentNode: RequisiteNode, path: string = 'root'): void => {
    if (!currentNode.id) {
      errors.push(`${path}: Node missing ID`);
    }

    if (!currentNode.type || !['course', 'group'].includes(currentNode.type)) {
      errors.push(`${path}: Invalid node type`);
    }

    if (currentNode.type === 'course') {
      if (!currentNode.course) {
        errors.push(`${path}: Course node missing course data`);
      } else if (!currentNode.course.department || !currentNode.course.number) {
        errors.push(`${path}: Course node has incomplete course data`);
      } else if (currentNode.course.minimumGrade &&
                 !['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F'].includes(currentNode.course.minimumGrade)) {
        errors.push(`${path}: Invalid minimum grade "${currentNode.course.minimumGrade}"`);
      }
    }

    if (currentNode.type === 'group') {
      if (!currentNode.children) {
        errors.push(`${path}: Group node missing children array`);
      } else {
        if (currentNode.children.length === 0) {
          errors.push(`${path}: Group node has no children`);
        }

        if (currentNode.children.length > 1 && !currentNode.operator) {
          errors.push(`${path}: Group with multiple children missing operator`);
        }

        // Validate CHOOSE_N operator
        if (currentNode.operator === 'CHOOSE_N') {
          if (!currentNode.selectCount || currentNode.selectCount < 1) {
            errors.push(`${path}: CHOOSE_N operator requires selectCount >= 1`);
          }
          if (currentNode.selectCount && currentNode.selectCount > currentNode.children.length) {
            errors.push(`${path}: CHOOSE_N selectCount (${currentNode.selectCount}) cannot exceed number of children (${currentNode.children.length})`);
          }
        }

        currentNode.children.forEach((child, index) => {
          validateNode(child, `${path}.children[${index}]`);
        });
      }
    }
  };

  validateNode(node);

  return {
    isValid: errors.length === 0,
    errors
  };
};

// Get all course references from a requisite tree
export const getCoursesFromTree = (node: RequisiteNode): CourseReference[] => {
  const courses: CourseReference[] = [];

  const extractCourses = (currentNode: RequisiteNode): void => {
    if (currentNode.type === 'course' && currentNode.course) {
      if (currentNode.course.department && currentNode.course.number) {
        courses.push(currentNode.course);
      }
    }

    if (currentNode.type === 'group' && currentNode.children) {
      currentNode.children.forEach(child => extractCourses(child));
    }
  };

  extractCourses(node);
  return courses;
};

// Check if a tree contains a specific course
export const treeContainsCourse = (node: RequisiteNode, courseId: string): boolean => {
  const courses = getCoursesFromTree(node);
  return courses.some(course => `${course.department} ${course.number}` === courseId);
};

// Simplify a requisite tree by removing unnecessary nesting
export const simplifyTree = (node: RequisiteNode): RequisiteNode => {
  if (node.type === 'course') {
    return { ...node };
  }

  if (node.type === 'group' && node.children) {
    // First, recursively simplify children
    const simplifiedChildren = node.children.map(child => simplifyTree(child));

    // If group has only one child, return the child
    if (simplifiedChildren.length === 1) {
      return simplifiedChildren[0];
    }

    // Flatten groups with the same operator
    const flattenedChildren: RequisiteNode[] = [];
    simplifiedChildren.forEach(child => {
      if (child.type === 'group' && child.operator === node.operator && child.children) {
        flattenedChildren.push(...child.children);
      } else {
        flattenedChildren.push(child);
      }
    });

    return {
      ...node,
      children: flattenedChildren
    };
  }

  return { ...node };
};

// Convert old requisite format to new format (migration helper)
export const migrateOldRequisites = (oldRequisites: any[]): RequisiteRule[] => {
  // This is a placeholder for migrating from old format
  // Implementation would depend on the old format structure
  return [];
};

// Check for circular dependencies in requisites
export const hasCircularDependency = (courseId: string, rules: RequisiteRule[]): boolean => {
  const visited = new Set<string>();

  const checkNode = (node: RequisiteNode): boolean => {
    if (node.type === 'course' && node.course) {
      const nodeCourseId = `${node.course.department} ${node.course.number}`;
      if (nodeCourseId === courseId) {
        return true;
      }
    }

    if (node.type === 'group' && node.children) {
      return node.children.some(child => checkNode(child));
    }

    return false;
  };

  return rules.some(rule => checkNode(rule.expression));
};

// Get the depth of a requisite tree
export const getTreeDepth = (node: RequisiteNode): number => {
  if (node.type === 'course') {
    return 1;
  }

  if (node.type === 'group' && node.children) {
    return 1 + Math.max(...node.children.map(child => getTreeDepth(child)));
  }

  return 1;
};

// Count total nodes in a tree
export const countTreeNodes = (node: RequisiteNode): number => {
  if (node.type === 'course') {
    return 1;
  }

  if (node.type === 'group' && node.children) {
    return 1 + node.children.reduce((sum, child) => sum + countTreeNodes(child), 0);
  }

  return 1;
};