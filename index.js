const express = require('express');
const cors = require('cors');
const { MongoClient, ObjectId } = require('mongodb');
const {
  authenticateUser,
  authorizeAdmin,
} = require('./middleware/auth');

require('dotenv').config();

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const client = new MongoClient(process.env.MONGO_DB_URI);

async function connectToMongoDB() {
  try {
    await client.connect();

    const database = client.db("assignment10_db");
    const recipeCollection = database.collection("recipes");
    const purchaseCollection = database.collection("purchases");
    const userCollection = database.collection("user");
    const reportCollection = database.collection("recipeReports");
    // Test JWT Authentication
app.get('/auth-test', authenticateUser(userCollection), (req, res) => {
  res.send({
    success: true,
    message: 'JWT authentication successful',
    user: req.user,
  });
});

// Prevent duplicate reports from the same user
await reportCollection.createIndex(
  { recipeId: 1, reporterId: 1 },
  { unique: true }
);

    console.log('You successfully connected to MongoDB!');


    // GET all recipes with Category Filter & Pagination
    app.get('/recipes', async (req, res) => {
      try {
        const {
          category,
          page = 1,
          limit = 9
        } = req.query;

        const currentPage = Math.max(1, Number(page) || 1);
        const itemsPerPage = [9, 12].includes(Number(limit))
          ? Number(limit)
          : 9;

        const filter = {};

        // Category Filter
        if (category && category !== 'All') {
          filter.category = { $in: [category] };
        }

        // Pagination
        const skip = (currentPage - 1) * itemsPerPage;

        const recipes = await recipeCollection
          .find(filter)
          .sort({ _id: -1 })
          .skip(skip)
          .limit(itemsPerPage)
          .toArray();

        const totalRecipes = await recipeCollection.countDocuments(filter);

        res.send({
          recipes,
          totalRecipes,
          totalPages: Math.ceil(totalRecipes / itemsPerPage),
          currentPage,
          limit: itemsPerPage
        });

      } catch (error) {
        console.error(error);
        res.status(500).send({
          message: 'Failed to fetch recipes'
        });
      }
    });

    
    // GET favorite recipes by user ID
app.get('/users/:userId/favorites', async (req, res) => {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).send({
        message: 'User ID is required'
      });
    }

    const recipes = await recipeCollection
      .find({ favoriteBy: userId })
      .sort({ _id: -1 })
      .toArray();

    res.send(recipes);

  } catch (error) {
    console.error(error);
    res.status(500).send({
      message: 'Failed to fetch favorite recipes'
    });
  }
});



// GET Featured Recipes
app.get('/recipes/featured', async (req, res) => {
  try {
    const recipes = await recipeCollection
      .find({ isFeatured: true })
      .sort({ _id: -1 })
      .limit(6)
      .toArray();

    res.send(recipes);
  } catch (error) {
    console.error('Featured recipes error:', error);
    res.status(500).send({
      message: 'Failed to fetch featured recipes'
    });
  }
});


// GET Most Popular Recipes
app.get('/recipes/popular', async (req, res) => {
  try {
    const recipes = await recipeCollection
      .find({})
      .sort({ likesCount: -1, _id: -1 })
      .limit(6)
      .toArray();

    res.send(recipes);
  } catch (error) {
    console.error('Popular recipes error:', error);
    res.status(500).send({
      message: 'Failed to fetch popular recipes'
    });
  }
});



    // GET single recipe by ID
    app.get('/recipes/:id', async (req, res) => {
      try {
        const { id } = req.params;

        if (!ObjectId.isValid(id)) {
          return res.status(400).send({
            message: 'Invalid recipe ID'
          });
        }

        const recipe = await recipeCollection.findOne({
          _id: new ObjectId(id)
        });

        if (!recipe) {
          return res.status(404).send({
            message: 'Recipe not found'
          });
        }

        res.send(recipe);

      } catch (error) {
        console.error(error);
        res.status(500).send({
          message: 'Failed to fetch recipe details'
        });
      }
    });




    

    
// ADD NEW RECIPE WITH JWT AUTHENTICATION
app.post(
  '/recipes',
  authenticateUser(userCollection),
  async (req, res) => {
    try {
      const user = req.user;

      // Check free user recipe limit
      if (user.membership !== 'premium') {
        const totalRecipes = await recipeCollection.countDocuments({
          'author.userId': user.id,
        });

        if (totalRecipes >= 3) {
          return res.status(403).send({
            message:
              'Free membership allows only 3 recipes. Upgrade to Premium for unlimited recipes.',
            code: 'FREE_RECIPE_LIMIT_REACHED',
          });
        }
      }

      // Prepare recipe using verified user information
      const recipe = {
        ...req.body,
        author: {
          userId: user.id,
          name: user.name,
          email: user.email,
          image: user.image || '',
        },
        price: 5,
        likesCount: 0,
        likedBy: [],
        favoriteBy: [],
      };

      const result = await recipeCollection.insertOne(recipe);

      res.send({
        success: true,
        insertedId: result.insertedId,
      });
    } catch (error) {
      console.error('Add recipe error:', error);

      res.status(500).send({
        message: 'Failed to add recipe',
      });
    }
  }
);



    // LIKE a recipe
    app.patch('/recipes/:id/like', async (req, res) => {
      try {
        const { id } = req.params;
        const { userId } = req.body;

        if (!ObjectId.isValid(id)) {
          return res.status(400).send({
            message: 'Invalid recipe ID'
          });
        }

        if (!userId) {
          return res.status(400).send({
            message: 'User ID is required'
          });
        }

        const recipeId = new ObjectId(id);

        const result = await recipeCollection.updateOne(
          {
            _id: recipeId,
            likedBy: { $ne: userId }
          },
          {
            $inc: { likesCount: 1 },
            $addToSet: { likedBy: userId }
          }
        );

        const recipe = await recipeCollection.findOne({
          _id: recipeId
        });

        if (!recipe) {
          return res.status(404).send({
            message: 'Recipe not found'
          });
        }

        res.send({
          success: true,
          alreadyLiked: result.modifiedCount === 0,
          likesCount: recipe.likesCount || 0
        });

      } catch (error) {
        console.error(error);
        res.status(500).send({
          message: 'Failed to like recipe'
        });
      }
    });
    // FAVORITE / UNFAVORITE a recipe
app.patch('/recipes/:id/favorite', async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.body;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: 'Invalid recipe ID'
      });
    }

    if (!userId) {
      return res.status(400).send({
        message: 'User ID is required'
      });
    }

    const recipeId = new ObjectId(id);

    const recipe = await recipeCollection.findOne({
      _id: recipeId
    });

    if (!recipe) {
      return res.status(404).send({
        message: 'Recipe not found'
      });
    }

    const favoriteBy = recipe.favoriteBy || [];
    const isFavorite = favoriteBy.includes(userId);

    if (isFavorite) {
      await recipeCollection.updateOne(
        { _id: recipeId },
        { $pull: { favoriteBy: userId } }
      );
    } else {
      await recipeCollection.updateOne(
        { _id: recipeId },
        { $addToSet: { favoriteBy: userId } }
      );
    }

    res.send({
      success: true,
      isFavorite: !isFavorite,
      message: isFavorite
        ? 'Recipe removed from favorites'
        : 'Recipe added to favorites'
    });

  } catch (error) {
    console.error(error);
    res.status(500).send({
      message: 'Failed to update favorite'
    });
  }
});

// GET User Recipe Usage and Membership
app.get(
  '/users/:userId/recipe-limit',
  authenticateUser(userCollection),
  async (req, res) => {
    try {
      const { userId } = req.params;
      const authenticatedUser = req.user;

      // Verify requested user matches logged-in user
      if (userId !== authenticatedUser.id) {
        return res.status(403).send({
          message: 'You are not allowed to access this information',
        });
      }

      const totalRecipes = await recipeCollection.countDocuments({
        'author.userId': authenticatedUser.id,
      });

      const isPremium = authenticatedUser.membership === 'premium';

      res.send({
        membership: isPremium ? 'premium' : 'free',
        totalRecipes,
        recipeLimit: isPremium ? null : 3,
        remainingRecipes: isPremium
          ? null
          : Math.max(0, 3 - totalRecipes),
      });

    } catch (error) {
      console.error('Recipe limit error:', error);

      res.status(500).send({
        message: 'Failed to fetch recipe usage',
      });
    }
  }
);


// GET recipes by author ID
app.get(
  '/users/:userId/recipes',
  authenticateUser(userCollection),
  async (req, res) => {
    try {
      const { userId } = req.params;

      // Verify requested user matches logged-in user
      if (userId !== req.user.id) {
        return res.status(403).send({
          message: 'You are not allowed to access these recipes',
        });
      }

      const recipes = await recipeCollection
        .find({ 'author.userId': req.user.id })
        .sort({ _id: -1 })
        .toArray();

      res.send(recipes);

    } catch (error) {
      console.error('User recipes error:', error);

      res.status(500).send({
        message: 'Failed to fetch user recipes',
      });
    }
  }
);



// UPDATE a recipe (Recipe Owner) with JWT Authentication
app.patch(
  '/users/recipes/:id',
  authenticateUser(userCollection),
  async (req, res) => {
    try {
      const user = req.user;
      const { id } = req.params;

      if (!ObjectId.isValid(id)) {
        return res.status(400).send({
          message: 'Invalid recipe ID',
        });
      }

      const allowedFields = [
        'recipeName',
        'category',
        'cuisineType',
        'difficulty',
        'preparationTime',
        'ingredients',
        'instructions',
        'image',
      ];

      const updatedData = {};

      allowedFields.forEach((field) => {
        if (req.body[field] !== undefined) {
          updatedData[field] = req.body[field];
        }
      });

      if (Object.keys(updatedData).length === 0) {
        return res.status(400).send({
          message: 'No update data provided',
        });
      }

      const result = await recipeCollection.updateOne(
        {
          _id: new ObjectId(id),
          'author.userId': user.id,
        },
        {
          $set: updatedData,
        }
      );

      if (result.matchedCount === 0) {
        return res.status(404).send({
          message: 'Recipe not found or you are not the owner',
        });
      }

      res.send({
        success: true,
        message: 'Recipe updated successfully',
      });

    } catch (error) {
      console.error('User update recipe error:', error);

      res.status(500).send({
        message: 'Failed to update recipe',
      });
    }
  }
);


// CREATE a Recipe Report (User)
app.post('/reports', async (req, res) => {
  try {
    const secretKey = req.headers['x-user-api-secret'];
    const reporterId = req.headers['x-user-id'];
    const reporterEmail = req.headers['x-user-email'];

    if (
      !process.env.USER_API_SECRET ||
      secretKey !== process.env.USER_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    if (!reporterId) {
      return res.status(401).send({
        message: 'User ID is required'
      });
    }

    const { recipeId, reason } = req.body;

    const allowedReasons = [
      'Spam',
      'Offensive Content',
      'Copyright Issue'
    ];

    if (!recipeId || !ObjectId.isValid(recipeId)) {
      return res.status(400).send({
        message: 'Invalid recipe ID'
      });
    }

    if (!allowedReasons.includes(reason)) {
      return res.status(400).send({
        message: 'Invalid report reason'
      });
    }

    // Check whether recipe exists
    const recipe = await recipeCollection.findOne({
      _id: new ObjectId(recipeId)
    });

    if (!recipe) {
      return res.status(404).send({
        message: 'Recipe not found'
      });
    }

    // Check duplicate report
    const existingReport = await reportCollection.findOne({
      recipeId,
      reporterId
    });

    if (existingReport) {
      return res.status(409).send({
        message: 'You have already reported this recipe'
      });
    }

    const report = {
      recipeId,
      recipeName: recipe.recipeName || 'Untitled Recipe',
      reporterId,
      reporterEmail: reporterEmail || '',
      reason,
      status: 'pending',
      createdAt: new Date()
    };

    const result = await reportCollection.insertOne(report);

    res.status(201).send({
      success: true,
      message: 'Recipe reported successfully',
      insertedId: result.insertedId
    });

  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).send({
        message: 'You have already reported this recipe'
      });
    }

    console.error('Create report error:', error);

    res.status(500).send({
      message: 'Failed to submit report'
    });
  }
});


// GET all Recipe Reports (Admin)
app.get('/admin/reports', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const reports = await reportCollection
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    res.send(reports);

  } catch (error) {
    console.error('Admin reports error:', error);

    res.status(500).send({
      message: 'Failed to fetch reports'
    });
  }
});


// DISMISS a Recipe Report (Admin)
app.patch('/admin/reports/:id/dismiss', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: 'Invalid report ID'
      });
    }

    const result = await reportCollection.updateOne(
      {
        _id: new ObjectId(id),
        status: 'pending'
      },
      {
        $set: {
          status: 'dismissed',
          dismissedAt: new Date()
        }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        message: 'Pending report not found'
      });
    }

    res.send({
      success: true,
      message: 'Report dismissed successfully'
    });

  } catch (error) {
    console.error('Dismiss report error:', error);

    res.status(500).send({
      message: 'Failed to dismiss report'
    });
  }
});


// REMOVE RECIPE through a Report (Admin)
app.delete('/admin/reports/:id/remove-recipe', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: 'Invalid report ID'
      });
    }

    const report = await reportCollection.findOne({
      _id: new ObjectId(id),
      status: 'pending'
    });

    if (!report) {
      return res.status(404).send({
        message: 'Pending report not found'
      });
    }

    if (!ObjectId.isValid(report.recipeId)) {
      return res.status(400).send({
        message: 'Invalid recipe ID in report'
      });
    }

    const deleteResult = await recipeCollection.deleteOne({
      _id: new ObjectId(report.recipeId)
    });

    if (deleteResult.deletedCount === 0) {
      return res.status(404).send({
        message: 'Recipe not found'
      });
    }

    await reportCollection.updateMany(
      {
        recipeId: report.recipeId,
        status: 'pending'
      },
      {
        $set: {
          status: 'resolved',
          action: 'recipe_removed',
          resolvedAt: new Date()
        }
      }
    );

    res.send({
      success: true,
      message: 'Recipe removed and reports resolved successfully'
    });

  } catch (error) {
    console.error('Remove reported recipe error:', error);

    res.status(500).send({
      message: 'Failed to remove reported recipe'
    });
  }
});

// SAVE a purchase
app.post('/purchases', async (req, res) => {
  try {
    const secretKey = req.headers['x-purchase-secret'];

if (secretKey !== process.env.PURCHASE_SECRET_KEY) {
  return res.status(401).send({
    message: 'Unauthorized request'
  });
}
    const {
  userId,
  recipeId,
  sessionId,
  amount,
  paymentStatus,
  transactionId
} = req.body;

    if (!userId || !recipeId || !sessionId) {
      return res.status(400).send({
        message: 'Missing purchase information'
      });
    }

    // Prevent duplicate purchases
    const existingPurchase = await purchaseCollection.findOne({
      sessionId
    });

    if (existingPurchase) {
      return res.send({
        success: true,
        message: 'Purchase already saved'
      });
    }

    const purchase = {
  userId,
  recipeId,
  sessionId,
  amount,
  paymentStatus,
  transactionId,
  purchasedAt: new Date()
};

    const result = await purchaseCollection.insertOne(purchase);

    res.send({
      success: true,
      insertedId: result.insertedId
    });

  } catch (error) {
    console.error(error);
    res.status(500).send({
      message: 'Failed to save purchase'
    });
  }
});


// ACTIVATE PREMIUM MEMBERSHIP
app.post('/membership/activate', async (req, res) => {
  try {
    const secretKey = req.headers['x-purchase-secret'];

    if (
      !process.env.PURCHASE_SECRET_KEY ||
      secretKey !== process.env.PURCHASE_SECRET_KEY
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const {
      userId,
      sessionId,
      amount,
      paymentStatus,
      transactionId
    } = req.body;

    if (
      !userId ||
      !ObjectId.isValid(userId) ||
      !sessionId ||
      !transactionId ||
      paymentStatus !== 'paid' ||
      Number(amount) !== 10
    ) {
      return res.status(400).send({
        message: 'Invalid membership information'
      });
    }

    // Check whether user exists
    const user = await userCollection.findOne({
      _id: new ObjectId(userId)
    });

    if (!user) {
      return res.status(404).send({
        message: 'User not found'
      });
    }

    // Activate membership only if not already premium
    if (user.membership !== 'premium') {
      await userCollection.updateOne(
        { _id: new ObjectId(userId) },
        {
          $set: {
            membership: 'premium',
            membershipStartedAt: new Date(),
            membershipExpiresAt: null
          }
        }
      );
    }

    // Save membership transaction without duplicates
    await purchaseCollection.updateOne(
      { sessionId },
      {
        $setOnInsert: {
          userId,
          sessionId,
          amount: 10,
          paymentStatus: 'paid',
          transactionId,
          paymentType: 'membership',
          purchasedAt: new Date()
        }
      },
      { upsert: true }
    );

    res.send({
      success: true,
      message: 'Premium membership activated successfully'
    });

  } catch (error) {
    console.error('Membership activation error:', error);

    res.status(500).send({
      message: 'Failed to activate membership'
    });
  }
});



// Admin Dashboard Overview Statistics
app.get('/admin/overview', async (req, res) => {
  try {
    const secretKey = req.headers["x-admin-api-secret"];

if (
  !process.env.ADMIN_API_SECRET ||
  secretKey !== process.env.ADMIN_API_SECRET
) {
  return res.status(401).send({
    message: "Unauthorized request",
  });
}
    const totalUsers = await userCollection.countDocuments();
    const totalRecipes = await recipeCollection.countDocuments();

    const totalPremiumMembers = await userCollection.countDocuments({
  membership: "premium"
});
    const totalReports = await reportCollection.countDocuments({
  status: 'pending'
});

    res.send({
      totalUsers,
      totalRecipes,
      totalPremiumMembers,
      totalReports
    });
  } catch (error) {
    console.error("Admin overview error:", error);
    res.status(500).send({
      message: "Failed to load dashboard statistics"
    });
  }
});



    // GET all recipes for Admin
    app.get('/admin/recipes', async (req, res) => {
      try {
        const secretKey = req.headers['x-admin-api-secret'];

        if (
          !process.env.ADMIN_API_SECRET ||
          secretKey !== process.env.ADMIN_API_SECRET
        ) {
          return res.status(401).send({
            message: 'Unauthorized request'
          });
        }

        const recipes = await recipeCollection
          .find({})
          .sort({ _id: -1 })
          .toArray();

        res.send(recipes);

      } catch (error) {
        console.error('Admin recipes error:', error);

        res.status(500).send({
          message: 'Failed to fetch recipes'
        });
      }
    });



 // FEATURE / UNFEATURE RECIPE (Admin)
app.patch('/admin/recipes/:id/feature', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const { id } = req.params;
    const { isFeatured } = req.body;

    if (typeof isFeatured !== 'boolean') {
      return res.status(400).send({
        message: 'Invalid featured status'
      });
    }

    const result = await recipeCollection.updateOne(
      { _id: new ObjectId(id) },
      {
        $set: { isFeatured }
      }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        message: 'Recipe not found'
      });
    }

    res.send({
      success: true,
      message: isFeatured
        ? 'Recipe featured successfully'
        : 'Recipe unfeatured successfully'
    });

  } catch (error) {
    console.error('Feature recipe error:', error);

    res.status(500).send({
      message: 'Failed to update recipe'
    });
  }
});

// UPDATE a recipe (Admin)
app.patch('/admin/recipes/:id', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: 'Invalid recipe ID'
      });
    }

    const updatedData = { ...req.body };
    delete updatedData._id;

    if (Object.keys(updatedData).length === 0) {
      return res.status(400).send({
        message: 'No update data provided'
      });
    }

    const result = await recipeCollection.updateOne(
      { _id: new ObjectId(id) },
      { $set: updatedData }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        message: 'Recipe not found'
      });
    }

    res.send({
      success: true,
      message: 'Recipe updated successfully'
    });

  } catch (error) {
    console.error('Admin update recipe error:', error);

    res.status(500).send({
      message: 'Failed to update recipe'
    });
  }
});

// DELETE a recipe (Admin)
app.delete('/admin/recipes/:id', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: 'Invalid recipe ID'
      });
    }

    const result = await recipeCollection.deleteOne({
      _id: new ObjectId(id)
    });

    if (result.deletedCount === 0) {
      return res.status(404).send({
        message: 'Recipe not found'
      });
    }

    res.send({
      success: true,
      message: 'Recipe deleted successfully'
    });

  } catch (error) {
    console.error('Admin delete recipe error:', error);

    res.status(500).send({
      message: 'Failed to delete recipe'
    });
  }
});

// GET all users for Admin
app.get('/admin/users', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const users = await userCollection
      .find(
        {},
        {
          projection: {
            name: 1,
            email: 1,
            image: 1,
            role: 1,
            createdAt: 1,
            banned: 1,
          }
        }
      )
      .sort({ createdAt: -1 })
      .toArray();

    res.send(users);

  } catch (error) {
    console.error('Admin users error:', error);

    res.status(500).send({
      message: 'Failed to fetch users'
    });
  }
});


// Block a user
app.patch('/admin/users/:id/block', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: 'Invalid user ID'
      });
    }

    const result = await userCollection.updateOne(
      { _id: new ObjectId(id), role: { $ne: 'admin' } },
      { $set: { banned: true } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        message: 'User not found or cannot be blocked'
      });
    }

    res.send({
      success: true,
      message: 'User blocked successfully'
    });
  } catch (error) {
    console.error('Block user error:', error);
    res.status(500).send({
      message: 'Failed to block user'
    });
  }
});


// Unblock a user
app.patch('/admin/users/:id/unblock', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).send({
        message: 'Invalid user ID'
      });
    }

    const result = await userCollection.updateOne(
      { _id: new ObjectId(id), role: { $ne: 'admin' } },
      { $set: { banned: false } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).send({
        message: 'User not found or cannot be unblocked'
      });
    }

    res.send({
      success: true,
      message: 'User unblocked successfully'
    });
  } catch (error) {
    console.error('Unblock user error:', error);
    res.status(500).send({
      message: 'Failed to unblock user'
    });
  }
});


// GET all transactions for Admin
app.get('/admin/transactions', async (req, res) => {
  try {
    const secretKey = req.headers['x-admin-api-secret'];

    if (
      !process.env.ADMIN_API_SECRET ||
      secretKey !== process.env.ADMIN_API_SECRET
    ) {
      return res.status(401).send({
        message: 'Unauthorized request'
      });
    }

    // Get all purchases
    const purchases = await purchaseCollection
      .find({})
      .sort({ purchasedAt: -1 })
      .toArray();

    // Get unique user IDs
    const userIds = [
      ...new Set(purchases.map(purchase => purchase.userId))
    ];

    // Find users from user collection
    const validUserIds = userIds
      .filter(id => ObjectId.isValid(id))
      .map(id => new ObjectId(id));

    const users = await userCollection
      .find({ _id: { $in: validUserIds } })
      .toArray();

    // Create user lookup map
    const userMap = new Map(
      users.map(user => [
        user._id.toString(),
        {
          name: user.name || 'Unknown User',
          email: user.email || 'No email'
        }
      ])
    );

    // Combine transaction and user information
    const transactions = purchases.map(purchase => ({
      _id: purchase._id,
      user: userMap.get(purchase.userId) || {
        name: 'Unknown User',
        email: 'No email'
      },
      amount: purchase.amount,
      date: purchase.purchasedAt,
      paymentStatus: purchase.paymentStatus || 'Unknown',
      transactionId: purchase.transactionId || 'N/A'
    }));

    res.send(transactions);

  } catch (error) {
    console.error('Admin transactions error:', error);

    res.status(500).send({
      message: 'Failed to fetch transactions'
    });
  }
});


// GET purchased recipes by user ID

app.get('/users/:userId/purchased', async (req, res) => {
  try {
    const { userId } = req.params;

    if (!userId) {
      return res.status(400).send({
        message: 'User ID is required'
      });
    }

    // Find all purchases of the user
    const purchases = await purchaseCollection
      .find({ userId })
      .sort({ purchasedAt: -1 })
      .toArray();

    // Get valid recipe IDs
    const recipeIds = purchases
      .map(purchase => purchase.recipeId)
      .filter(id => ObjectId.isValid(id))
      .map(id => new ObjectId(id));

    // Find purchased recipes
    const recipes = await recipeCollection
      .find({ _id: { $in: recipeIds } })
      .toArray();

    // Create a map for easy recipe lookup
    const recipeMap = new Map(
      recipes.map(recipe => [recipe._id.toString(), recipe])
    );

    // Combine recipe and purchase information
    const purchasedRecipes = purchases
      .map(purchase => {
        const recipe = recipeMap.get(String(purchase.recipeId));

        if (!recipe) return null;

        return {
  ...recipe,
  purchaseId: purchase._id.toString(),
  amount: purchase.amount,
  purchasedAt: purchase.purchasedAt
};
      })
      .filter(Boolean);

    res.send(purchasedRecipes);

  } catch (error) {
    console.error(error);
    res.status(500).send({
      message: 'Failed to fetch purchased recipes'
    });
  }
});



    
// DELETE a recipe with JWT authentication
app.delete(
  '/recipes/:id',
  authenticateUser(userCollection),
  async (req, res) => {
    try {
      const { id } = req.params;
      const user = req.user;

      if (!ObjectId.isValid(id)) {
        return res.status(400).send({
          message: 'Invalid recipe ID',
        });
      }

      // Find recipe
      const recipe = await recipeCollection.findOne({
        _id: new ObjectId(id),
      });

      if (!recipe) {
        return res.status(404).send({
          message: 'Recipe not found',
        });
      }

      // Check recipe ownership
      if (recipe.author?.userId !== user.id) {
        return res.status(403).send({
          message: 'You are not allowed to delete this recipe',
        });
      }

      const result = await recipeCollection.deleteOne({
        _id: new ObjectId(id),
        'author.userId': user.id,
      });

      if (result.deletedCount === 0) {
        return res.status(404).send({
          message: 'Recipe not found',
        });
      }

      res.send({
        success: true,
        message: 'Recipe deleted successfully',
      });

    } catch (error) {
      console.error('Delete recipe error:', error);

      res.status(500).send({
        message: 'Failed to delete recipe',
      });
    }
  }
);



  } catch (err) {
    console.error('MongoDB connection failed:', err);
  }
}


app.get('/', (req, res) => {
  res.send('RecipeHub Server is Running!');
});


async function startServer() {
  await connectToMongoDB();

  app.listen(port, () => {
    console.log(`RecipeHub server listening on port ${port}`);
  });
}

startServer();
