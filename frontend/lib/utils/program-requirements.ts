import type { ProgramRequirementNode, ProgramRequirementOperator, CourseReference } from '../../types/admin';

// Generate a unique ID for nodes
export const generateProgramNodeId = (): string => {
  return `prog_node_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
};

// Create a new course node
export const createCourseNode = (course?: CourseReference): ProgramRequirementNode => {
  return {
    id: generateProgramNodeId(),
    type: 'course',
    course: course || { id: '', department: '', number: '', name: '' }
  };
};

// Create a new group node
export const createGroupNode = (
  operator: ProgramRequirementOperator = 'AND',
  children: ProgramRequirementNode[] = []
): ProgramRequirementNode => {
  const node: ProgramRequirementNode = {
    id: generateProgramNodeId(),
    type: 'group',
    operator,
    children
  };

  // Set default selectCount for CHOOSE_N
  if (operator === 'CHOOSE_N') {
    node.selectCount = 1;
  }

  return node;
};

// Create a new level requirement node
export const createLevelNode = (options?: {
  minLevel?: number;
  maxLevel?: number;
  courseCount?: number;
  department?: string;
  excludeCourses?: string[];
  minCredits?: number;
}): ProgramRequirementNode => {
  return {
    id: generateProgramNodeId(),
    type: 'level',
    minLevel: options?.minLevel || 100,
    maxLevel: options?.maxLevel,
    courseCount: options?.courseCount || 1,
    department: options?.department,
    excludeCourses: options?.excludeCourses || [],
    minCredits: options?.minCredits || 1,
  };
};

// Clone a program requirement tree (deep copy)
export const cloneProgramRequirementTree = (node: ProgramRequirementNode): ProgramRequirementNode => {
  const cloned: ProgramRequirementNode = {
    ...node,
    id: generateProgramNodeId()
  };

  if (node.course) {
    cloned.course = { ...node.course };
  }

  if (node.children) {
    cloned.children = node.children.map(child => cloneProgramRequirementTree(child));
  }

  if (node.excludeCourses) {
    cloned.excludeCourses = [...node.excludeCourses];
  }

  return cloned;
};

// Convert program requirement tree to human-readable text
export const programRequirementToText = (node: ProgramRequirementNode): string => {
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

  if (node.type === 'level') {
    const parts: string[] = [];

    if (node.courseCount) {
      parts.push(node.courseCount === 1 ? 'One' : `${node.courseCount}`);
    }

    if (node.minCredits && node.minCredits > 1) {
      parts.push(`${node.minCredits}-or-more credit hour`);
    }

    if (node.department) {
      parts.push(node.department);
    }

    parts.push('course' + (node.courseCount !== 1 ? 's' : ''));

    if (node.minLevel) {
      if (node.maxLevel) {
        parts.push(`numbered ${node.minLevel}-${node.maxLevel}`);
      } else {
        parts.push(`numbered ${node.minLevel} or higher`);
      }
    }

    let text = parts.join(' ');

    if (node.excludeCourses && node.excludeCourses.length > 0) {
      text += ` (excluding ${node.excludeCourses.join(', ')})`;
    }

    return text;
  }

  if (node.type === 'group') {
    if (!node.children || node.children.length === 0) {
      return '[Empty group]';
    }

    if (node.children.length === 1) {
      return programRequirementToText(node.children[0]);
    }

    const operator = node.operator || 'AND';
    const childTexts = node.children.map(child => programRequirementToText(child));

    if (operator === 'CHOOSE_N') {
      const count = node.selectCount || 1;
      const countText = count === 1 ? 'one' : count.toString();
      return `Choose ${countText} of: ${childTexts.join(', ')}`;
    }

    // If all children are simple courses, use simple format
    const allSimpleCourses = node.children.every(child =>
      child.type === 'course' && child.course && child.course.department && child.course.number
    );

    if (allSimpleCourses && operator === 'OR') {
      return childTexts.join(' or ');
    }

    if (allSimpleCourses && operator === 'AND') {
      return childTexts.join(', ');
    }

    // Use parentheses for complex expressions
    const separator = operator === 'OR' ? ' OR ' : ' AND ';
    const parenthesizedTexts = childTexts.map(text =>
      text.includes(' AND ') || text.includes(' OR ') || text.includes('Choose') ? `(${text})` : text
    );

    return parenthesizedTexts.join(separator);
  }

  return '';
};

// Validate program requirement tree structure
export const validateProgramRequirementTree = (
  node: ProgramRequirementNode
): { isValid: boolean; errors: string[] } => {
  const errors: string[] = [];

  const validateNode = (currentNode: ProgramRequirementNode, path: string = 'root'): void => {
    if (!currentNode.id) {
      errors.push(`${path}: Node missing ID`);
    }

    if (!currentNode.type) {
      errors.push(`${path}: Node missing type`);
      return;
    }

    if (currentNode.type === 'course') {
      if (!currentNode.course) {
        errors.push(`${path}: Course node missing course reference`);
      } else if (!currentNode.course.department || !currentNode.course.number) {
        errors.push(`${path}: Course node has incomplete course reference`);
      }
    }

    if (currentNode.type === 'group') {
      if (!currentNode.operator) {
        errors.push(`${path}: Group node missing operator`);
      }

      if (currentNode.operator === 'CHOOSE_N' && (!currentNode.selectCount || currentNode.selectCount < 1)) {
        errors.push(`${path}: CHOOSE_N group must have selectCount >= 1`);
      }

      if (!currentNode.children || currentNode.children.length === 0) {
        errors.push(`${path}: Group node has no children`);
      } else {
        if (currentNode.operator === 'CHOOSE_N' && currentNode.selectCount && currentNode.selectCount > currentNode.children.length) {
          errors.push(`${path}: CHOOSE_N selectCount (${currentNode.selectCount}) exceeds number of children (${currentNode.children.length})`);
        }

        currentNode.children.forEach((child, index) => {
          validateNode(child, `${path}.children[${index}]`);
        });
      }
    }

    if (currentNode.type === 'level') {
      if (!currentNode.minLevel || currentNode.minLevel < 100) {
        errors.push(`${path}: Level node must have minLevel >= 100`);
      }

      if (currentNode.maxLevel && currentNode.maxLevel <= (currentNode.minLevel || 0)) {
        errors.push(`${path}: Level node maxLevel must be greater than minLevel`);
      }

      if (!currentNode.courseCount || currentNode.courseCount < 1) {
        errors.push(`${path}: Level node must have courseCount >= 1`);
      }

      if (!currentNode.minCredits || currentNode.minCredits < 1) {
        errors.push(`${path}: Level node must have minCredits >= 1`);
      }
    }
  };

  validateNode(node);

  return {
    isValid: errors.length === 0,
    errors
  };
};

// Calculate estimated credits for a program requirement tree
export const calculateEstimatedCredits = (node: ProgramRequirementNode): number => {
  if (!node) return 0;

  if (node.type === 'course') {
    // CourseReference doesn't have a credits property, so default to 3
    return 3;
  }

  if (node.type === 'level') {
    const courseCount = node.courseCount || 1;
    const minCredits = node.minCredits || 3;
    return courseCount * minCredits;
  }

  if (node.type === 'group') {
    if (!node.children || node.children.length === 0) {
      return 0;
    }

    if (node.operator === 'CHOOSE_N') {
      // For CHOOSE_N, estimate based on selectCount and average of children
      const childCredits = node.children.map(child => calculateEstimatedCredits(child));
      const averageCredits = childCredits.reduce((sum, credits) => sum + credits, 0) / childCredits.length;
      const selectCount = node.selectCount || 1;
      return Math.round(averageCredits * selectCount);
    }

    if (node.operator === 'OR') {
      // For OR, take the minimum (conservative estimate)
      const childCredits = node.children.map(child => calculateEstimatedCredits(child));
      return Math.min(...childCredits);
    }

    // For AND, sum all children
    return node.children.reduce((sum, child) => sum + calculateEstimatedCredits(child), 0);
  }

  return 0;
};

// Find a node in the tree by ID
export const findNodeById = (tree: ProgramRequirementNode, targetId: string): ProgramRequirementNode | null => {
  if (tree.id === targetId) {
    return tree;
  }

  if (tree.children) {
    for (const child of tree.children) {
      const found = findNodeById(child, targetId);
      if (found) {
        return found;
      }
    }
  }

  return null;
};

// Update a node in the tree
export const updateNodeInTree = (
  tree: ProgramRequirementNode,
  nodeId: string,
  updates: Partial<ProgramRequirementNode>
): ProgramRequirementNode => {
  if (tree.id === nodeId) {
    return { ...tree, ...updates };
  }

  if (tree.children) {
    return {
      ...tree,
      children: tree.children.map(child => updateNodeInTree(child, nodeId, updates))
    };
  }

  return tree;
};

// Remove a node from the tree
export const removeNodeFromTree = (tree: ProgramRequirementNode, nodeId: string): ProgramRequirementNode | null => {
  if (tree.id === nodeId) {
    return null; // This node should be removed
  }

  if (tree.children) {
    const newChildren = tree.children
      .map(child => removeNodeFromTree(child, nodeId))
      .filter(child => child !== null) as ProgramRequirementNode[];

    return {
      ...tree,
      children: newChildren
    };
  }

  return tree;
};

// Add a node to a group
export const addNodeToGroup = (
  tree: ProgramRequirementNode,
  groupId: string,
  newNode: ProgramRequirementNode
): ProgramRequirementNode => {
  if (tree.id === groupId && tree.type === 'group') {
    return {
      ...tree,
      children: [...(tree.children || []), newNode]
    };
  }

  if (tree.children) {
    return {
      ...tree,
      children: tree.children.map(child => addNodeToGroup(child, groupId, newNode))
    };
  }

  return tree;
};